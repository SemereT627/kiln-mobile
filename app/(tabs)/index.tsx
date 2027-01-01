import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  ScrollView,
  Pressable,
  StyleSheet,
  Modal,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  Image,
  Animated,
  Alert,
  ActivityIndicator,
} from "react-native";
import * as Crypto from "expo-crypto";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { API_BASE_URL, supabase } from "@/lib/supabase";
import {
  cacheCatalog,
  getCachedCatalog,
  getUnsyncedOrderQuantities,
  enqueueOrder,
  getAllOrders,
  type CachedCeramic,
  type PaymentMethod,
} from "@/lib/db";
import { runOrderSync } from "@/lib/sync";
import { formatEthiopian } from "@/lib/ethiopian-calendar";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, getShadow, type ThemeColors } from "@/constants/theme";
import { formatQty, orderRef } from "@/components/order-card";
import {
  DashedLine,
  IconChip,
  PillTabs,
  ScreenHeader,
  StatusPill,
  bothCalendars,
  money,
} from "@/components/moonrow";

type CartLine = {
  ceramicId: string;
  ceramicName: string;
  quantity: number;
  priceAtSale: number | null;
  measurementUnit: string;
};

type LoadState = "loading" | "ready" | "error";

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank" },
  { value: "credit", label: "Credit" },
];

const price = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function stockLevel(stock: number, colors: ThemeColors) {
  if (stock <= 0) return { color: colors.danger, bg: colors.dangerSoft };
  if (stock < 5) return { color: colors.warning, bg: colors.warningSoft };
  return { color: colors.success, bg: colors.successSoft };
}

export default function SellScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [catalog, setCatalog] = useState<CachedCeramic[]>([]);
  const [pendingQty, setPendingQty] = useState<Record<string, number>>({});
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<CachedCeramic | null>(null);
  const [quantity, setQuantity] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [bankAccount, setBankAccount] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // The failed order being corrected; submitting replaces it.
  const [editing, setEditing] = useState<string | null>(null);
  const router = useRouter();
  const { edit } = useLocalSearchParams<{ edit?: string }>();

  const loadPendingQuantities = useCallback(async () => {
    const orders = await getUnsyncedOrderQuantities();
    setPendingQty(orders);
  }, []);

  const loadCatalog = useCallback(async (isInitial: boolean) => {
    if (isInitial) {
      // Show the saved catalog at once: offline, the request below can take
      // half a minute to give up.
      const saved = await getCachedCatalog();
      if (saved.length > 0) {
        setCatalog(saved);
        setLoadState("ready");
      }
    }
    try {
      // The catalog API requires a signed-in user (no public reads).
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("no session");
      const res = await fetch(`${API_BASE_URL}/api/ceramics?limit=-1`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) throw new Error("fetch failed");
      const json = await res.json();
      const items: CachedCeramic[] = (json.data || []).map((i: any) => ({
        id: i._id,
        name: i.name,
        productId: i.productId,
        brand: i.brand,
        size: i.size,
        measurementUnit: i.measurementUnit || "m²",
        pricePerUnit: i.pricePerUnit ?? null,
        currentStock: i.currentStock,
        imageUrl: i.imageUrl ?? null,
      }));
      await cacheCatalog(items);
      setCatalog(items);
      setLastSyncedAt(Date.now());
      setLoadState("ready");
      setRefreshFailed(false);
    } catch {
      const cached = await getCachedCatalog();
      if (cached.length > 0) {
        setCatalog(cached);
        setLoadState("ready");
        // Only surface this when it's a refresh of an already-loaded catalog —
        // the initial load has its own dedicated "error" empty state.
        if (!isInitial) setRefreshFailed(true);
      } else if (isInitial) {
        setLoadState("error");
      }
    }
  }, []);

  useEffect(() => {
    loadCatalog(true);
    loadPendingQuantities();
  }, [loadCatalog, loadPendingQuantities]);

  useFocusEffect(
    useCallback(() => {
      loadPendingQuantities();
    }, [loadPendingQuantities]),
  );

  function resetOrder() {
    setCart([]);
    setEditing(null);
    setPaymentMethod("cash");
    setBankAccount("");
    setNotes("");
  }

  // "Edit and resend" in the queue opens this screen with the order's id.
  useEffect(() => {
    if (!edit || loadState === "loading") return;
    router.setParams({ edit: undefined });
    if (cart.length > 0 || editing) {
      Alert.alert("Finish your current order first", "Submit or clear the order in your cart, then edit this one.");
      return;
    }
    getAllOrders().then((orders) => {
      const order = orders.find((o) => o.clientId === edit && o.status === "rejected");
      if (!order) return;
      setCart(
        order.items.map((i) => {
          const product = catalog.find((c) => c.id === i.ceramicId);
          return {
            ceramicId: i.ceramicId,
            ceramicName: i.ceramicName,
            quantity: i.quantity,
            priceAtSale: product?.pricePerUnit ?? null,
            measurementUnit: product?.measurementUnit ?? "m²",
          };
        }),
      );
      setEditing(order.clientId);
      setPaymentMethod(order.paymentMethod);
      setBankAccount(order.bankAccount ?? "");
      setNotes(order.notes ?? "");
      setReviewOpen(true);
    });
  }, [edit, loadState, cart.length, editing, catalog, router]);

  async function handleRefresh() {
    setRefreshing(true);
    await Promise.all([runOrderSync(), loadCatalog(catalog.length === 0)]);
    await loadPendingQuantities();
    setRefreshing(false);
  }

  function openSaleModal(item: CachedCeramic) {
    setSelected(item);
    setQuantity("");
  }

  function stepQuantity(delta: number) {
    const next = Math.max(0, Math.round(((parseFloat(quantity) || 0) + delta) * 100) / 100);
    setQuantity(next > 0 ? String(next) : "");
  }

  function addToCart() {
    if (!selected) return;
    const qty = parseFloat(quantity);
    if (!qty || qty <= 0) return;

    setCart((prev) => {
      const existing = prev.find((l) => l.ceramicId === selected.id);
      if (existing) {
        return prev.map((l) =>
          l.ceramicId === selected.id ? { ...l, quantity: l.quantity + qty } : l,
        );
      }
      return [
        ...prev,
        {
          ceramicId: selected.id,
          ceramicName: selected.name,
          quantity: qty,
          priceAtSale: selected.pricePerUnit,
          measurementUnit: selected.measurementUnit,
        },
      ];
    });
    setSelected(null);
    setQuantity("");
  }

  function removeFromCart(ceramicId: string) {
    setCart((prev) => prev.filter((l) => l.ceramicId !== ceramicId));
  }

  function updateCartQuantity(ceramicId: string, qty: number) {
    setCart((prev) => prev.map((l) => (l.ceramicId === ceramicId ? { ...l, quantity: qty } : l)));
  }

  const cartTotal = useMemo(
    () => cart.reduce((sum, l) => sum + l.quantity * (l.priceAtSale ?? 0), 0),
    [cart],
  );

  async function submitOrder() {
    if (cart.length === 0) return;
    if (paymentMethod === "bank_transfer" && !bankAccount.trim()) return;

    setSubmitting(true);
    const clientId = Crypto.randomUUID();
    try {
      await enqueueOrder({
        clientId,
        paymentMethod,
        bankAccount: paymentMethod === "bank_transfer" ? bankAccount.trim() : null,
        notes: notes.trim() || null,
        items: cart.map((l) => ({
          ceramicId: l.ceramicId,
          ceramicName: l.ceramicName,
          quantity: l.quantity,
          priceAtSale: l.priceAtSale,
        })),
        replaces: editing,
      });
    } catch (err) {
      console.error("submitOrder: enqueueOrder failed", err);
      Alert.alert(
        "Couldn't save order",
        "Something went wrong saving this order on your device. Please try again.",
      );
      return;
    } finally {
      setSubmitting(false);
    }
    resetOrder();
    setReviewOpen(false);
    await loadPendingQuantities();
    // Best-effort immediate sync; if offline this just stays queued.
    runOrderSync().then(loadPendingQuantities);
  }

  // Non-blocking heads-up when the entered quantity exceeds this device's
  // best estimate of what's left (server does the real oversell check at
  // sync time — this can be wrong if another device already sold stock).
  const selectedPendingQty = selected ? (pendingQty[selected.id] ?? 0) : 0;
  const selectedCartQty = selected
    ? (cart.find((l) => l.ceramicId === selected.id)?.quantity ?? 0)
    : 0;
  const estimatedAvailable = selected
    ? selected.currentStock - selectedPendingQty - selectedCartQty
    : 0;
  const enteredQty = parseFloat(quantity) || 0;
  const exceedsEstimatedStock = !!selected && enteredQty > 0 && enteredQty > estimatedAvailable;

  const filtered = useMemo(
    () =>
      catalog.filter(
        (c) =>
          c.name.toLowerCase().includes(search.toLowerCase()) ||
          c.productId.toLowerCase().includes(search.toLowerCase()),
      ),
    [catalog, search],
  );

  const submitDisabled =
    submitting || cart.length === 0 || (paymentMethod === "bank_transfer" && !bankAccount.trim());
  const selectedLevel = stockLevel(estimatedAvailable, colors);
  const now = new Date();

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Sell"
        subtitle={bothCalendars(now, formatEthiopian(now))}
        topInset={insets.top}
        right={<SyncPill lastSyncedAt={lastSyncedAt} loadState={loadState} />}
      />

      <View style={styles.top}>
        <View style={styles.catalogCard}>
          <View style={styles.catalogChip}>
            <Ionicons name="cube-outline" size={18} color="#fff" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.cardTitle}>Catalog</Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              {loadState === "loading" ? "Loading…" : `${catalog.length} products · saved offline`}
            </Text>
          </View>
          <View style={styles.vDivider} />
          <Pressable
            style={styles.iconButton}
            onPress={handleRefresh}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh catalog"
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={colors.text} />
            ) : (
              <Ionicons name="refresh" size={18} color={colors.text} />
            )}
          </Pressable>
        </View>

        {refreshFailed && (
          <View style={styles.issueBanner}>
            <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
            <Text style={styles.issueText}>
              Couldn't refresh — showing the last saved catalog. Stock may be out of date.
            </Text>
          </View>
        )}

        {editing && (
          <View style={styles.issueBanner}>
            <Ionicons name="create-outline" size={16} color={colors.danger} />
            <Text style={styles.issueText}>
              Fixing order #{orderRef(editing)}. Add or remove products, then submit it again.
            </Text>
            <Pressable onPress={resetOrder} hitSlop={12} accessibilityRole="button">
              <Text style={[styles.issueText, { flex: 0 }]}>Cancel</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.search}
            placeholder="Search name or code"
            placeholderTextColor={colors.textFaint}
            value={search}
            onChangeText={setSearch}
            accessibilityLabel="Search products"
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch("")} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.textFaint} />
            </Pressable>
          )}
        </View>
      </View>

      {loadState === "loading" ? (
        <CatalogSkeleton />
      ) : loadState === "error" ? (
        <ErrorState onRetry={() => loadCatalog(true)} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primaryText}
              colors={[colors.primary]}
            />
          }
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: cart.length > 0 ? 96 : 16 }}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews
          ListHeaderComponent={
            filtered.length > 0 ? (
              <View style={styles.listHeader}>
                <Text style={styles.listTitle}>Products</Text>
                <Text style={styles.listCount}>
                  {filtered.length} {filtered.length === 1 ? "result" : "results"}
                </Text>
              </View>
            ) : null
          }
          renderItem={({ item, index }) => (
            <CatalogRow
              item={item}
              pendingQty={pendingQty[item.id] ?? 0}
              onPress={openSaleModal}
              first={index === 0}
              last={index === filtered.length - 1}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Ionicons name="cube-outline" size={40} color={colors.textFaint} />
              <Text style={styles.emptyTitle}>No products found</Text>
              <Text style={styles.emptySubtitle}>
                {search ? "Try a different name or product ID." : "The catalog is empty right now."}
              </Text>
            </View>
          }
        />
      )}

      <CartBar count={cart.length} total={cartTotal} onPress={() => setReviewOpen(true)} />

      {/* Quantity picker for a tapped catalog item */}
      <Modal
        visible={!!selected}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable
            style={styles.modalScrim}
            onPress={() => setSelected(null)}
            accessibilityLabel="Close"
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.handle} />

            <View style={styles.sheetHead}>
              <Thumb uri={selected?.imageUrl ?? null} size={76} />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={styles.sheetTitle} numberOfLines={2}>
                  {selected?.name}
                </Text>
                <Text style={styles.sheetMeta} numberOfLines={1}>
                  {selected?.brand} · {selected?.size} · {selected?.productId}
                </Text>
                <View style={{ marginTop: 4 }}>
                  <StatusPill
                    mono
                    label={`${formatQty(Math.max(0, estimatedAvailable))} ${selected?.measurementUnit ?? ""} left`}
                    color={selectedLevel.color}
                    bg={selectedLevel.bg}
                  />
                </View>
              </View>
              <Pressable
                style={styles.iconButton}
                onPress={() => setSelected(null)}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={18} color={colors.text} />
              </Pressable>
            </View>

            <View>
              <DashedLine />
              <View style={styles.priceRow}>
                <Text style={styles.mutedLabel}>Price</Text>
                <Text style={styles.priceValue}>
                  {selected?.pricePerUnit != null ? (
                    <>
                      {price(selected.pricePerUnit)} ETB
                      <Text style={styles.unitText}> / {selected.measurementUnit}</Text>
                    </>
                  ) : (
                    "No price set"
                  )}
                </Text>
              </View>
              <DashedLine />
            </View>

            <View style={{ gap: 10 }}>
              <Text style={styles.fieldLabel}>Quantity ({selected?.measurementUnit ?? ""})</Text>
              <View style={styles.stepper}>
                <Pressable
                  style={styles.stepButton}
                  onPress={() => stepQuantity(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Less"
                >
                  <Ionicons name="remove" size={20} color={colors.text} />
                </Pressable>
                <TextInput
                  style={styles.stepInput}
                  placeholder="0"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="decimal-pad"
                  value={quantity}
                  onChangeText={setQuantity}
                  autoFocus
                  accessibilityLabel="Quantity"
                />
                <Pressable
                  style={[styles.stepButton, styles.stepButtonInk]}
                  onPress={() => stepQuantity(1)}
                  accessibilityRole="button"
                  accessibilityLabel="More"
                >
                  <Ionicons name="add" size={20} color={colors.onInk} />
                </Pressable>
              </View>
              {selectedPendingQty > 0 && (
                <Text style={styles.hint}>
                  {formatQty(selectedPendingQty)} {selected?.measurementUnit} already in queued orders
                </Text>
              )}
              {exceedsEstimatedStock && (
                <View style={styles.warnBox}>
                  <Ionicons name="warning-outline" size={14} color={colors.warning} />
                  <Text style={styles.warnText}>
                    Only ~{formatQty(Math.max(0, estimatedAvailable))} {selected?.measurementUnit} estimated
                    left — the server will reject this if stock ran out.
                  </Text>
                </View>
              )}
            </View>

            {selected?.pricePerUnit != null && (
              <View style={styles.totalRow}>
                <Text style={styles.mutedLabel}>Line total</Text>
                <Text style={styles.totalValue}>
                  {money(enteredQty * selected.pricePerUnit)}
                  <Text style={styles.unitText}> ETB</Text>
                </Text>
              </View>
            )}

            <View style={styles.actions}>
              <Pressable style={[styles.button, styles.buttonOutline]} onPress={() => setSelected(null)}>
                <Text style={styles.buttonOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.button, styles.buttonPrimary, { flex: 1.6 }, !quantity && styles.disabled]}
                onPress={addToCart}
                disabled={!quantity}
              >
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={styles.buttonPrimaryText}>Add to cart</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Review order / payment method / submit */}
      <Modal visible={reviewOpen} animationType="slide" onRequestClose={() => setReviewOpen(false)}>
        <KeyboardAvoidingView
          style={[styles.review, { paddingTop: insets.top }]}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.reviewHeader}>
            <Pressable
              style={[styles.iconButton, styles.backButton]}
              onPress={() => setReviewOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.reviewTitle}>Review order</Text>
              <Text style={styles.cardSub}>
                {cart.length} {cart.length === 1 ? "item" : "items"}
              </Text>
            </View>
          </View>

          <ScrollView
            contentContainerStyle={styles.reviewContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.listCard}>
              {cart.map((item, i) => (
                <View key={item.ceramicId}>
                  {i > 0 && <DashedLine />}
                  <View style={styles.cartLine}>
                    <View style={styles.cartLineTop}>
                      <Text style={styles.cartLineName} numberOfLines={1}>
                        {item.ceramicName}
                      </Text>
                      <Text style={styles.cartLineTotal}>
                        {money(item.quantity * (item.priceAtSale ?? 0))}
                      </Text>
                    </View>
                    <View style={styles.cartLineBottom}>
                      {editing && item.priceAtSale == null ? (
                        <Text style={[styles.cartLineQty, { color: colors.danger }]} numberOfLines={1}>
                          Not sold any more. Remove it.
                        </Text>
                      ) : (
                        <Text style={styles.cartLineQty} numberOfLines={1}>
                          {formatQty(item.quantity)} {item.measurementUnit} ×{" "}
                          {item.priceAtSale != null ? price(item.priceAtSale) : "—"}
                        </Text>
                      )}
                      <Pressable
                        style={styles.smallButton}
                        onPress={() =>
                          updateCartQuantity(item.ceramicId, Math.max(0.01, item.quantity - 1))
                        }
                        accessibilityLabel={`Less ${item.ceramicName}`}
                      >
                        <Ionicons name="remove" size={16} color={colors.text} />
                      </Pressable>
                      <Pressable
                        style={styles.smallButton}
                        onPress={() => updateCartQuantity(item.ceramicId, item.quantity + 1)}
                        accessibilityLabel={`More ${item.ceramicName}`}
                      >
                        <Ionicons name="add" size={16} color={colors.text} />
                      </Pressable>
                      <Pressable
                        style={styles.smallButton}
                        onPress={() => removeFromCart(item.ceramicId)}
                        accessibilityLabel={`Remove ${item.ceramicName}`}
                      >
                        <Ionicons name="close" size={16} color={colors.danger} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}
            </View>

            <View style={[styles.listCard, styles.cardPad]}>
              <View style={styles.cardHead}>
                <IconChip icon="cash-outline" />
                <Text style={styles.cardHeadTitle}>Payment</Text>
              </View>
              <PillTabs options={PAYMENT_OPTIONS} value={paymentMethod} onChange={setPaymentMethod} />

              {paymentMethod === "bank_transfer" && (
                <TextInput
                  style={styles.field}
                  placeholder="Bank account sent to"
                  placeholderTextColor={colors.textFaint}
                  value={bankAccount}
                  onChangeText={setBankAccount}
                />
              )}

              {paymentMethod === "credit" && (
                <View style={styles.warnBox}>
                  <Ionicons name="information-circle-outline" size={16} color={colors.warning} />
                  <Text style={styles.warnText}>
                    This order will be flagged for the admin as payment not yet received.
                  </Text>
                </View>
              )}

              <Text style={styles.mutedLabel}>Notes (optional)</Text>
              <TextInput
                style={[styles.field, styles.notes]}
                placeholder="Customer, delivery, anything the admin should know"
                placeholderTextColor={colors.textFaint}
                value={notes}
                onChangeText={setNotes}
                multiline
              />
            </View>

            <View style={[styles.listCard, styles.cardPad]}>
              <View style={styles.summaryRow}>
                <Text style={styles.mutedLabel}>Items</Text>
                <Text style={styles.summaryValue}>{cart.length}</Text>
              </View>
              <DashedLine />
              <View style={styles.summaryRow}>
                <Text style={styles.cardTitle}>Total</Text>
                <Text style={styles.reviewTotal}>
                  {money(cartTotal)}
                  <Text style={styles.unitText}> ETB</Text>
                </Text>
              </View>
            </View>
          </ScrollView>

          <View style={[styles.reviewFooter, { paddingBottom: insets.bottom + 12 }]}>
            <Pressable
              style={[styles.button, styles.buttonPrimary, styles.buttonTall, submitDisabled && styles.disabled]}
              onPress={submitOrder}
              disabled={submitDisabled}
            >
              <Text style={styles.buttonPrimaryText}>{submitting ? "Submitting…" : "Submit order"}</Text>
              {!submitting && <Ionicons name="arrow-forward" size={18} color="#fff" />}
            </Pressable>
            <Text style={styles.footNote}>Saved on this phone first. Admin approves it on the web.</Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

/** "2m ago" / "1h ago" style relative time — lets a seller tell at a glance
 * how stale the shown stock might be, not just that it's cached at all. */
function formatRelativeTime(fromMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - fromMs) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function SyncPill({ lastSyncedAt, loadState }: { lastSyncedAt: number | null; loadState: LoadState }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!lastSyncedAt) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [lastSyncedAt]);

  const offline = loadState === "error";
  return (
    <View style={styles.syncPill}>
      <View
        style={[
          styles.syncDot,
          { backgroundColor: offline ? colors.danger : lastSyncedAt ? colors.live : colors.textFaint },
        ]}
      />
      <Text style={[styles.syncPillText, offline && { color: colors.danger }]}>
        {offline ? "Offline" : lastSyncedAt ? `Synced ${formatRelativeTime(lastSyncedAt, now)}` : "Cached"}
      </Text>
    </View>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.emptyWrap}>
      <Ionicons name="cloud-offline-outline" size={40} color={colors.textFaint} />
      <Text style={styles.emptyTitle}>Can't reach the server</Text>
      <Text style={styles.emptySubtitle}>Check your connection, then try again.</Text>
      <Pressable style={[styles.button, styles.buttonPrimary, styles.retryButton]} onPress={onRetry}>
        <Ionicons name="refresh" size={16} color="#fff" />
        <Text style={styles.buttonPrimaryText}>Retry</Text>
      </Pressable>
    </View>
  );
}

function CatalogSkeleton() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
      <View style={[styles.listCard, { paddingHorizontal: 16 }]}>
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={styles.rowInner}>
            <View style={styles.skeletonThumb} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={[styles.skeletonLine, { width: "60%" }]} />
              <View style={[styles.skeletonLine, { width: "40%" }]} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function CartBar({ count, total, onPress }: { count: number; total: number; onPress: () => void }) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const translateY = useRef(new Animated.Value(80)).current;

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: count > 0 ? 0 : 80,
      useNativeDriver: true,
      damping: 18,
      stiffness: 220,
      mass: 0.6,
    }).start();
  }, [count > 0, translateY]);

  if (count === 0) return null;

  return (
    <Animated.View style={[styles.cartBarWrap, { transform: [{ translateY }] }]}>
      <Pressable
        style={[styles.cartBar, getShadow(scheme).floating]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Review ${count} items, ${money(total)} ETB`}
      >
        <View style={styles.cartCount}>
          <Text style={styles.cartCountText}>{count}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cartLabel}>
            {count} {count === 1 ? "item" : "items"} in cart
          </Text>
          <Text style={styles.cartTotal} numberOfLines={1}>
            {money(total)} ETB
          </Text>
        </View>
        <View style={styles.cartAction}>
          <Text style={styles.buttonPrimaryText}>Review</Text>
          <Ionicons name="arrow-forward" size={16} color="#fff" />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Thumb({ uri, size }: { uri: string | null; size: number }) {
  const { colors } = useTheme();
  const box = { width: size, height: size, borderRadius: size >= 64 ? 16 : 12 };
  return uri ? (
    <Image source={{ uri }} style={[box, { backgroundColor: colors.surfaceMuted }]} />
  ) : (
    <View style={[box, { backgroundColor: colors.surfaceMuted, alignItems: "center", justifyContent: "center" }]}>
      <Ionicons name="image-outline" size={size / 2.6} color={colors.textFaint} />
    </View>
  );
}

function CatalogRow({
  item,
  pendingQty,
  onPress,
  first,
  last,
}: {
  item: CachedCeramic;
  pendingQty: number;
  onPress: (item: CachedCeramic) => void;
  first: boolean;
  last: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const estimatedStock = item.currentStock - pendingQty;
  const isOut = estimatedStock <= 0;
  // The server refuses orders for a product without a price.
  const blocked = isOut || item.pricePerUnit == null;
  const level = stockLevel(estimatedStock, colors);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        first && styles.rowFirst,
        last && styles.rowLast,
        pressed && !blocked && styles.rowPressed,
      ]}
      onPress={() => !blocked && onPress(item)}
      disabled={blocked}
    >
      {!first && <DashedLine />}
      <View style={[styles.rowInner, blocked && styles.rowDisabled]}>
        <Thumb uri={item.imageUrl} size={48} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {item.brand} · {item.size} · {item.productId}
          </Text>
        </View>
        <View style={styles.rowRight}>
          {item.pricePerUnit == null ? (
            <Text style={styles.rowSubtitle}>No price yet</Text>
          ) : (
            <Text style={styles.rowPrice} numberOfLines={1}>
              {price(item.pricePerUnit)}
              <Text style={styles.unitText}> ETB</Text>
            </Text>
          )}
          <StatusPill
            mono
            label={isOut ? "Out of stock" : `${estimatedStock.toFixed(2)} ${item.measurementUnit}`}
            color={level.color}
            bg={level.bg}
          />
        </View>
      </View>
    </Pressable>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    top: { paddingHorizontal: 16, gap: 12, paddingBottom: 4 },

    syncPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 36,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    syncDot: { width: 8, height: 8, borderRadius: radius.pill },
    syncPillText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },

    catalogCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: radius.card,
      backgroundColor: colors.surface,
    },
    catalogChip: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    cardTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    cardSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
    vDivider: { width: 1, height: 24, backgroundColor: colors.border },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
    },

    issueBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.dangerSoft,
      borderRadius: radius.lg,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    issueText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.danger },

    searchWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      height: 48,
      paddingHorizontal: 18,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    search: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, height: "100%" },

    listHeader: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      paddingHorizontal: 4,
      paddingTop: 12,
      paddingBottom: 10,
    },
    listTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    listCount: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

    row: { backgroundColor: colors.surface, paddingHorizontal: 16 },
    rowFirst: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, paddingTop: 4 },
    rowLast: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, paddingBottom: 4 },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    rowInner: { flexDirection: "row", alignItems: "center", gap: 12, height: 72 },
    rowDisabled: { opacity: 0.5 },
    rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    rowSubtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 3 },
    rowRight: { alignItems: "flex-end", gap: 6, flexShrink: 0, maxWidth: "42%" },
    rowPrice: { fontFamily: fonts.monoSemibold, fontSize: 13, color: colors.text },
    unitText: { fontFamily: fonts.mono, color: colors.textMuted },

    emptyWrap: { alignItems: "center", marginTop: 72, paddingHorizontal: 32, gap: 4 },
    emptyTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginTop: 12 },
    emptySubtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, textAlign: "center" },
    retryButton: { flex: 0, paddingHorizontal: 22, marginTop: 16 },

    skeletonThumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surfaceMuted },
    skeletonLine: { height: 10, borderRadius: 5, backgroundColor: colors.surfaceMuted },

    listCard: { backgroundColor: colors.surface, borderRadius: radius.card },
    cardPad: { padding: 16, gap: 12 },
    cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
    cardHeadTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },

    cartBarWrap: { position: "absolute", left: 16, right: 16, bottom: 12 },
    cartBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      height: 60,
      paddingLeft: 10,
      paddingRight: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.ink,
    },
    cartCount: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      backgroundColor: "rgba(127,127,127,0.2)",
      alignItems: "center",
      justifyContent: "center",
    },
    cartCountText: { fontFamily: fonts.monoSemibold, fontSize: 15, color: colors.onInk },
    cartLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.onInkMuted },
    cartTotal: { fontFamily: fonts.monoSemibold, fontSize: 16, color: colors.onInk },
    cartAction: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 44,
      paddingHorizontal: 18,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },

    modalOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
    modalScrim: StyleSheet.absoluteFill,
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      paddingHorizontal: 20,
      paddingTop: 10,
      gap: 18,
    },
    handle: { alignSelf: "center", width: 40, height: 5, borderRadius: radius.pill, backgroundColor: colors.border },
    sheetHead: { flexDirection: "row", alignItems: "center", gap: 14 },
    sheetTitle: { fontFamily: fonts.semibold, fontSize: 19, color: colors.text, letterSpacing: -0.2 },
    sheetMeta: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
    priceRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 14,
    },
    mutedLabel: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
    priceValue: { fontFamily: fonts.monoSemibold, fontSize: 15, color: colors.text },
    fieldLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      height: 64,
      paddingHorizontal: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
    },
    stepButton: {
      width: 48,
      height: 48,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    stepButtonInk: { backgroundColor: colors.ink },
    stepInput: {
      flex: 1,
      textAlign: "center",
      fontFamily: fonts.monoSemibold,
      fontSize: 28,
      color: colors.text,
      paddingVertical: 0,
    },
    hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
    warnBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      backgroundColor: colors.warningSoft,
      borderRadius: radius.md,
      padding: 10,
    },
    warnText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: colors.warning },
    totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    totalValue: { fontFamily: fonts.monoSemibold, fontSize: 22, color: colors.text },

    actions: { flexDirection: "row", gap: 10 },
    button: {
      flex: 1,
      flexDirection: "row",
      gap: 8,
      height: 52,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonTall: { flex: 0, height: 56 },
    buttonPrimary: { backgroundColor: colors.primary },
    buttonPrimaryText: { fontFamily: fonts.semibold, fontSize: 15, color: "#fff" },
    buttonOutline: { borderWidth: 1, borderColor: colors.ink },
    buttonOutlineText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
    disabled: { opacity: 0.5 },

    review: { flex: 1, backgroundColor: colors.background },
    reviewHeader: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    backButton: { width: 44, height: 44, backgroundColor: colors.surface },
    reviewTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
    reviewContent: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
    cartLine: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
    cartLineTop: { flexDirection: "row", alignItems: "center", gap: 10 },
    cartLineName: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    cartLineTotal: { fontFamily: fonts.monoSemibold, fontSize: 14, color: colors.text },
    cartLineBottom: { flexDirection: "row", alignItems: "center", gap: 8 },
    cartLineQty: { flex: 1, fontFamily: fonts.mono, fontSize: 12, color: colors.textMuted },
    smallButton: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
    },
    field: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.text,
      backgroundColor: colors.surfaceMuted,
      borderRadius: radius.pill,
      paddingHorizontal: 16,
      height: 48,
    },
    notes: { borderRadius: 14, height: 76, paddingTop: 12, textAlignVertical: "top" },
    summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    summaryValue: { fontFamily: fonts.mono, fontSize: 14, color: colors.textMuted },
    reviewTotal: { fontFamily: fonts.monoSemibold, fontSize: 24, color: colors.text },
    reviewFooter: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
    footNote: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, textAlign: "center" },
  });
}
