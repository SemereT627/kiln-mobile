import { supabase, API_BASE_URL } from "@/lib/supabase";
import {
  getPendingOrders,
  markOrdersSyncing,
  markOrderSynced,
  markOrderRejectedSync,
  resetOrdersSyncingToPending,
  updateOrderApprovalStatuses,
  applyOrderItemAdjustments,
  setOrderServerId,
  setSyncIssue,
} from "@/lib/db";

type SyncResult =
  | { clientId: string; status: "synced"; id: string }
  | { clientId: string; status: "rejected"; reason: string };

let orderSyncing = false;

const listeners = new Set<() => void>();

/** Calls back when background sync may have changed what an open screen shows. */
export function onOrdersChanged(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sends queued orders in the background, then lets open screens refresh:
 * always when `back` online or in the app, otherwise only if something was sent. */
export async function syncInBackground({ back }: { back: boolean }) {
  const { synced, rejected } = await runOrderSync();
  if (back || synced + rejected > 0) listeners.forEach((listener) => listener());
}

/**
 * Pushes all locally-queued orders to POST /api/orders/sync. Safe to call
 * repeatedly (NetInfo reconnect, app foreground, pull-to-refresh) — a sync
 * already in flight is skipped rather than run twice, and the server dedupes
 * by client_id.
 */
export async function runOrderSync(): Promise<{ synced: number; rejected: number }> {
  if (orderSyncing) return { synced: 0, rejected: 0 };
  orderSyncing = true;

  try {
    await resetOrdersSyncingToPending();

    const pending = await getPendingOrders();
    if (pending.length === 0) return { synced: 0, rejected: 0 };

    // No session here means the token can't be renewed right now (offline).
    // The orders stay queued; a real sign-out shows the login screen instead.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return { synced: 0, rejected: 0 };

    await markOrdersSyncing(pending.map((o) => o.clientId));

    const res = await fetch(`${API_BASE_URL}/api/orders/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        orders: pending.map((o) => ({
          clientId: o.clientId,
          paymentMethod: o.paymentMethod,
          bankAccount: o.bankAccount,
          notes: o.notes,
          goodsLeftAt: o.goodsLeftAt,
          items: o.items.map((i) => ({
            ceramicId: i.ceramicId,
            quantity: i.quantity,
            agreedPrice: i.agreedPrice ?? null,
          })),
        })),
      }),
    });

    if (!res.ok) {
      console.error("runOrderSync: server responded", res.status, await res.text().catch(() => ""));
      if (res.status === 401 || res.status === 403) {
        await setSyncIssue("The server didn't accept this account. Your orders are safe. Log out and back in, or ask the admin.");
      }
      await resetOrdersSyncingToPending();
      return { synced: 0, rejected: 0 };
    }

    await setSyncIssue(null);
    const { results }: { results: SyncResult[] } = await res.json();

    let synced = 0;
    let rejected = 0;
    const seen = new Set<string>();
    for (const result of results) {
      seen.add(result.clientId);
      if (result.status === "synced") {
        await markOrderSynced(result.clientId, result.id || null);
        synced++;
      } else {
        await markOrderRejectedSync(result.clientId, result.reason);
        rejected++;
      }
    }

    // The server is expected to report a result for every order it received —
    // if it dropped one (errored out mid-loop, response truncated)
    // (or left it out because of a temporary problem on its side), reset it
    // to 'pending' now rather than leaving it stuck "Syncing…" until the next
    // sync attempt's resetOrdersSyncingToPending() happens to catch it.
    const unmatched = pending.filter((o) => !seen.has(o.clientId)).map((o) => o.clientId);
    if (unmatched.length > 0) {
      console.error("runOrderSync: server omitted results for", unmatched);
      await resetOrdersSyncingToPending();
    }

    return { synced, rejected };
  } catch (err) {
    console.error("runOrderSync: request failed", err);
    await resetOrdersSyncingToPending();
    return { synced: 0, rejected: 0 };
  } finally {
    orderSyncing = false;
  }
}

export type ServerOrder = {
  id: string;
  clientId: string | null;
  status: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  goodsLeftAt: string | null;
  paymentMethod: "cash" | "bank_transfer" | "credit";
  bankAccount: string | null;
  notes: string | null;
  createdAt: string;
  items: {
    ceramicId: string;
    productName: string;
    quantity: number;
    priceAtSale: number;
  }[];
};

/**
 * Refreshes the seller's synced orders with their current admin-review
 * status, and returns the full list — used both to write back local status
 * (below) and, by the caller, to show orders synced from this seller's
 * *other* devices, which never have a local row here. Best-effort — returns
 * null and no-ops offline. Called on Queue tab focus / pull-to-refresh, not
 * part of the write-side sync above.
 */
export async function refreshOrderApprovalStatuses(): Promise<ServerOrder[] | null> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      console.error("refreshOrderApprovalStatuses: no session");
      return null;
    }

    const res = await fetch(`${API_BASE_URL}/api/orders?mine=1&limit=-1`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!res.ok) {
      console.error(
        "refreshOrderApprovalStatuses: server responded",
        res.status,
        await res.text().catch(() => ""),
      );
      return null;
    }

    const { data }: { data: ServerOrder[] } = await res.json();
    const updates = data
      .filter((o) => o.clientId)
      .map((o) => ({
        clientId: o.clientId as string,
        approvalStatus: o.status,
        rejectionReason: o.rejectionReason,
        goodsLeftAt: o.goodsLeftAt ?? null,
      }));
    await updateOrderApprovalStatuses(updates);

    for (const order of data) {
      if (order.clientId) {
        // Backfills rows that synced before server_id tracking existed, or
        // whose sync response was lost after the server had already
        // committed — this refresh is the fallback path either way.
        await setOrderServerId(order.clientId, order.id);
      }
      if (order.status !== "rejected" && order.clientId) {
        await applyOrderItemAdjustments(order.clientId, order.items ?? []);
      }
    }

    return data;
  } catch (err) {
    console.error("refreshOrderApprovalStatuses: failed", err);
    return null;
  }
}
