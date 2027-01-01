import { useRef, useEffect, useMemo } from "react";
import { View, Text, Pressable, Animated, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, type ThemeColors } from "@/constants/theme";
import type { PendingOrder } from "@/lib/db";
import { Divider, StatusPill, money } from "@/components/moonrow";

export function getSyncStatusMap(
  colors: ThemeColors,
): Record<
  PendingOrder["status"],
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string | null }
> {
  return {
    pending: { label: "Queued", icon: "time-outline", color: colors.warning, bg: colors.warningSoft },
    syncing: { label: "Syncing…", icon: "sync-outline", color: colors.onPrimarySoft, bg: colors.primarySoft },
    synced: { label: "Synced", icon: "checkmark-circle-outline", color: colors.success, bg: null },
    rejected: { label: "Sync failed", icon: "alert-circle-outline", color: colors.danger, bg: colors.dangerSoft },
  };
}

export function getApprovalMap(
  colors: ThemeColors,
): Record<NonNullable<PendingOrder["approvalStatus"]>, { label: string; color: string; bg: string }> {
  return {
    pending: { label: "Not checked yet", color: colors.warning, bg: colors.warningSoft },
    approved: { label: "Checked", color: colors.success, bg: colors.successSoft },
    rejected: { label: "Rejected", color: colors.danger, bg: colors.dangerSoft },
  };
}

export const PAYMENT: Record<
  PendingOrder["paymentMethod"],
  { label: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  cash: { label: "Cash", icon: "cash-outline" },
  bank_transfer: { label: "Bank", icon: "business-outline" },
  credit: { label: "Credit", icon: "time-outline" },
};

export const REASON_LABEL: Record<string, string> = {
  insufficient_stock: "Not enough stock left — adjust quantity or discard.",
  invalid_ceramic: "A product here was removed or has no price. Edit the order to fix it.",
  invalid_payload: "Something in this order is missing. Edit it and send again.",
};

/** Short, stable reference from the sync id — this domain has no
 * human-assigned order number, so the first 6 chars stand in for one. */
export function orderRef(clientId: string) {
  return clientId.replace(/-/g, "").slice(0, 6).toUpperCase();
}

/** Quantities come from arbitrary m² math and can carry float noise
 * (e.g. 35.459999999999994) — always display at most 2 decimal places. */
export function formatQty(value: number) {
  return (Math.round(value * 100) / 100).toString();
}

/** Whether the goods left the shop, and on which day. */
export function goodsLabel(order: PendingOrder) {
  if (!order.goodsLeftAt) return "Goods still in the shop";
  return `Goods left ${new Date(order.goodsLeftAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

/** Order total with the admin's final quantity/price where they changed it. */
export function orderTotal(order: PendingOrder) {
  return order.items.reduce(
    (sum, i) => sum + (i.finalQuantity ?? i.quantity) * (i.finalPriceAtSale ?? i.priceAtSale ?? 0),
    0,
  );
}

/** Sync state: a soft pill while it needs attention, plain green text once synced. */
export function SyncBadge({ status }: { status: PendingOrder["status"] }) {
  const { colors } = useTheme();
  const s = getSyncStatusMap(colors)[status];
  if (s.bg) return <StatusPill label={s.label} icon={s.icon} color={s.color} bg={s.bg} />;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <Ionicons name={s.icon} size={14} color={s.color} />
      <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: s.color }}>{s.label}</Text>
    </View>
  );
}

export function OrderCard({
  order,
  index,
  onPress,
  onDiscard,
  onEdit,
}: {
  order: PendingOrder;
  index: number;
  onPress: (order: PendingOrder) => void;
  onDiscard: (clientId: string) => void;
  onEdit: (clientId: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const APPROVAL = useMemo(() => getApprovalMap(colors), [colors]);

  const enter = useRef(new Animated.Value(0)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: 260,
      delay: Math.min(index, 8) * 35,
      useNativeDriver: true,
    }).start();
  }, [enter, index]);

  const quantity = order.items.reduce((sum, i) => sum + (i.finalQuantity ?? i.quantity), 0);
  const total = orderTotal(order);
  const payment = PAYMENT[order.paymentMethod];

  return (
    <Animated.View
      style={{
        opacity: enter,
        transform: [
          { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
          { scale: pressScale },
        ],
      }}
    >
      <Pressable
        onPress={() => onPress(order)}
        onPressIn={() => Animated.spring(pressScale, { toValue: 0.98, useNativeDriver: true, speed: 40 }).start()}
        onPressOut={() => Animated.spring(pressScale, { toValue: 1, useNativeDriver: true, speed: 30 }).start()}
        style={styles.card}
      >
        <View style={styles.headerRow}>
          <Text style={styles.ref}>#{orderRef(order.clientId)}</Text>
          <Text style={styles.time}>
            {new Date(order.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
          </Text>
          <View style={{ marginLeft: "auto" }}>
            <SyncBadge status={order.status} />
          </View>
        </View>

        <View style={styles.totalsRow}>
          <Text style={styles.total} allowFontScaling={false} numberOfLines={1}>
            {money(total)}
            <Text style={styles.totalCurrency}> ETB</Text>
          </Text>
          <View style={styles.paymentChip}>
            <Ionicons name={payment.icon} size={14} color={colors.text} />
            <Text style={styles.paymentChipText}>{payment.label}</Text>
          </View>
        </View>
        <Text style={styles.totalsSub}>
          {order.items.length} item{order.items.length !== 1 ? "s" : ""} · {formatQty(quantity)} m²
        </Text>

        <Divider />
        <View style={styles.itemsPreview}>
          {order.items.slice(0, 2).map((line) => {
            const adjusted =
              (line.finalQuantity != null && line.finalQuantity !== line.quantity) ||
              (line.finalPriceAtSale != null && line.finalPriceAtSale !== line.priceAtSale);
            return (
              <View key={line.ceramicId} style={styles.itemRow}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {line.ceramicName}
                </Text>
                {adjusted ? (
                  <Text style={styles.itemQty}>
                    <Text style={styles.itemQtyOriginal}>{formatQty(line.quantity)}</Text>{" "}
                    <Text style={styles.itemQtyFinal}>{formatQty(line.finalQuantity ?? line.quantity)} m²</Text>
                  </Text>
                ) : (
                  <Text style={styles.itemQty}>{formatQty(line.quantity)} m²</Text>
                )}
              </View>
            );
          })}
          {order.items.length > 2 && (
            <Text style={styles.moreItems}>+{order.items.length - 2} more · tap to view all</Text>
          )}
        </View>

        {order.approvalStatus !== "rejected" && (
          <StatusPill
            label={goodsLabel(order)}
            icon={order.goodsLeftAt ? "checkmark-outline" : "time-outline"}
            color={order.goodsLeftAt ? colors.text : colors.warning}
            bg={order.goodsLeftAt ? colors.surfaceMuted : colors.warningSoft}
          />
        )}

        {order.status === "synced" && order.approvalStatus && (
          <StatusPill
            label={
              APPROVAL[order.approvalStatus].label +
              (order.approvalStatus === "rejected" && order.rejectionReason ? `: ${order.rejectionReason}` : "")
            }
            color={APPROVAL[order.approvalStatus].color}
            bg={APPROVAL[order.approvalStatus].bg}
          />
        )}

        {order.status === "rejected" && (
          <>
            <Text style={styles.reason}>
              {REASON_LABEL[order.failReason ?? ""] ?? "This order could not be synced."}
            </Text>
            <View style={styles.failedActions}>
              <Pressable style={styles.editButton} onPress={() => onEdit(order.clientId)}>
                <Ionicons name="create-outline" size={14} color={colors.onInk} />
                <Text style={styles.editButtonText}>Edit and resend</Text>
              </Pressable>
              <Pressable style={styles.discardButton} onPress={() => onDiscard(order.clientId)}>
                <Ionicons name="trash-outline" size={14} color={colors.danger} />
                <Text style={styles.discardButtonText}>Discard</Text>
              </Pressable>
            </View>
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.card,
      padding: 16,
      marginBottom: 12,
      gap: 10,
    },
    headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    ref: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
    time: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },

    totalsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    total: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 22, color: colors.text },
    totalCurrency: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },
    totalsSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: -4 },
    paymentChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      height: 28,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
    },
    paymentChipText: { fontFamily: fonts.medium, fontSize: 12, color: colors.text },

    itemsPreview: { gap: 6 },
    itemRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
    itemName: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.text },
    itemQty: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },
    itemQtyOriginal: { textDecorationLine: "line-through", color: colors.textFaint },
    itemQtyFinal: { color: colors.text },
    moreItems: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

    reason: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    failedActions: { flexDirection: "row", gap: 8 },
    editButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      height: 32,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.ink,
    },
    editButtonText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.onInk },
    discardButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      alignSelf: "flex-start",
      height: 32,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    discardButtonText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.danger },
  });
}
