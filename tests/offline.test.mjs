import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { enqueueOrder, getAllOrders, getSyncIssue, setOrderGoodsLeft } from "@/lib/db";
import { onOrdersChanged, refreshOrderApprovalStatuses, runOrderSync, syncInBackground } from "@/lib/sync";
import * as phone from "@/lib/supabase";

console.error = () => {};
// Supabase waits up to 25 seconds between its retries while offline; don't.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, _ms, ...args) => realTimeout(fn, 0, ...args);
const KEY = "sb-project-auth-token";
const USER = { id: "seller-1", email: "seller@example.test" };
const store = (globalThis.secureStore ??= new Map());

/** What the fake network answers; throwing means "no connection". */
let network;
globalThis.fetch = async (input, init) => network(String(input?.url ?? input), init);
const offline = async () => {
  throw new TypeError("Network request failed");
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const syncAnswers = (answer) => async (url, init) => {
  assert.match(url, /\/api\/orders\/sync$/);
  return answer(JSON.parse(init.body).orders);
};

function signIn({ expiresIn }) {
  store.set(
    KEY,
    JSON.stringify({
      access_token: "access",
      refresh_token: randomUUID(),
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + expiresIn,
      user: USER,
    }),
  );
}

async function saveOrder(over = {}) {
  const clientId = randomUUID();
  await enqueueOrder({
    clientId,
    paymentMethod: "cash",
    bankAccount: null,
    notes: null,
    items: [{ ceramicId: "tile", ceramicName: "Tile", quantity: 2, priceAtSale: 850 }],
    ...over,
  });
  return clientId;
}
const find = async (clientId) => (await getAllOrders()).find((o) => o.clientId === clientId);

beforeEach(async () => {
  network = offline;
  signIn({ expiresIn: 3600 });
  await getAllOrders(); // opens the database
  globalThis.phoneDb.exec("DELETE FROM pending_orders; DELETE FROM pending_order_items; DELETE FROM sync_state");
});

test("offline with an expired token: orders are still saved", async () => {
  signIn({ expiresIn: -7200 });
  const id = await saveOrder();
  assert.equal((await find(id)).status, "pending");
});

test("offline with an expired token: syncing keeps the order and asks for nothing", async () => {
  signIn({ expiresIn: -7200 });
  const id = await saveOrder();
  await runOrderSync();
  assert.equal((await find(id)).status, "pending");
  assert.equal(await getSyncIssue(), null);
  assert.equal((await phone.getStoredUser()).id, USER.id);
});

test("when the server refuses to renew the token, the seller is signed out", async () => {
  signIn({ expiresIn: -7200 });
  network = async () => json({ code: "refresh_token_not_found", message: "Invalid Refresh Token" }, 400);
  await phone.supabase.auth.getSession();
  assert.equal(await phone.getStoredUser(), null);
});

test("signing out works offline", async () => {
  await phone.signOut();
  assert.equal(await phone.getStoredUser(), null);
});

test("a temporary server problem keeps the order queued, then it goes through", async () => {
  const id = await saveOrder();
  network = syncAnswers(() => json({ results: [] }));
  await runOrderSync();
  assert.equal((await find(id)).status, "pending");
  network = syncAnswers(() => json({ error: "down" }, 500));
  await runOrderSync();
  assert.equal((await find(id)).status, "pending");
  network = syncAnswers((orders) =>
    json({ results: orders.map((o) => ({ clientId: o.clientId, status: "synced", id: "server-1" })) }),
  );
  await runOrderSync();
  assert.equal((await find(id)).status, "synced");
});

test("orders stuck on the old 'unknown_error' are sent again", async () => {
  const id = await saveOrder();
  globalThis.phoneDb.exec("UPDATE pending_orders SET status = 'rejected', fail_reason = 'unknown_error'");
  network = syncAnswers((orders) =>
    json({ results: orders.map((o) => ({ clientId: o.clientId, status: "synced", id: "server-1" })) }),
  );
  await runOrderSync();
  assert.equal((await find(id)).status, "synced");
});

test("a failed order can be corrected: one order remains, with its original time", async () => {
  const id = await saveOrder();
  globalThis.phoneDb.exec("UPDATE pending_orders SET created_at = '2026-12-30T08:00:00.000Z'");
  network = syncAnswers((orders) =>
    json({ results: orders.map((o) => ({ clientId: o.clientId, status: "rejected", reason: "invalid_ceramic" })) }),
  );
  await runOrderSync();
  assert.equal((await find(id)).failReason, "invalid_ceramic");

  const fixed = await saveOrder({ replaces: id });
  const orders = await getAllOrders();
  assert.deepEqual(orders.map((o) => [o.clientId, o.status, o.createdAt]), [[fixed, "pending", "2026-12-30T08:00:00.000Z"]]);
  assert.equal(orders[0].items.length, 1);
});

test("only a failed order can be replaced", async () => {
  const id = await saveOrder();
  await saveOrder({ replaces: id });
  assert.equal((await getAllOrders()).length, 2);
});

test("an open screen is told when background sync sent an order or came back online", async () => {
  let told = 0;
  const stop = onOrdersChanged(() => told++);
  await saveOrder();
  await syncInBackground({ back: false }); // still offline, nothing sent
  assert.equal(told, 0);
  network = syncAnswers((orders) =>
    json({ results: orders.map((o) => ({ clientId: o.clientId, status: "rejected", reason: "invalid_ceramic" })) }),
  );
  await syncInBackground({ back: false });
  assert.equal(told, 1);
  await syncInBackground({ back: true }); // nothing queued, but the connection is back
  assert.equal(told, 2);
  stop();
  await syncInBackground({ back: true });
  assert.equal(told, 2);
});

test("the agreed price and the day the goods left are sent with the order", async () => {
  await saveOrder({ goodsLeftAt: "2026-12-30T09:00:00.000Z" });
  let sent;
  network = syncAnswers((orders) => {
    sent = orders[0];
    return json({ results: [] });
  });
  await runOrderSync();
  assert.equal(sent.goodsLeftAt, "2026-12-30T09:00:00.000Z");
  assert.deepEqual(sent.items, [{ ceramicId: "tile", quantity: 2, agreedPrice: 850 }]);
});

test("an order queued before this version is sent without an agreed price", async () => {
  await saveOrder();
  globalThis.phoneDb.exec("UPDATE pending_order_items SET agreed_price = NULL");
  let sent;
  network = syncAnswers((orders) => {
    sent = orders[0];
    return json({ results: [] });
  });
  await runOrderSync();
  assert.equal(sent.goodsLeftAt, null);
  assert.equal(sent.items[0].agreedPrice, null);
});

test("goods that leave while the order is still queued are recorded on the phone", async () => {
  const id = await saveOrder();
  assert.equal(await setOrderGoodsLeft(id, "2026-12-31T09:00:00.000Z"), true);
  assert.equal((await find(id)).goodsLeftAt, "2026-12-31T09:00:00.000Z");
  // Once sent, only the server can change it.
  globalThis.phoneDb.exec("UPDATE pending_orders SET status = 'synced'");
  assert.equal(await setOrderGoodsLeft(id, "2026-12-31T10:00:00.000Z"), false);
});

test("a refresh brings back what the shop recorded and corrected before checking", async () => {
  const id = await saveOrder();
  globalThis.phoneDb.exec("UPDATE pending_orders SET status = 'synced'");
  network = async () =>
    json({
      data: [
        {
          id: "server-1",
          clientId: id,
          status: "pending",
          rejectionReason: null,
          goodsLeftAt: "2026-12-31T09:00:00+00:00",
          items: [{ ceramicId: "tile", productName: "Tile", quantity: 3, priceAtSale: 800 }],
        },
      ],
    });
  await refreshOrderApprovalStatuses();
  const order = await find(id);
  assert.equal(order.goodsLeftAt, "2026-12-31T09:00:00+00:00");
  assert.equal(order.items[0].finalQuantity, 3);
  assert.equal(order.items[0].finalPriceAtSale, 800);
});
