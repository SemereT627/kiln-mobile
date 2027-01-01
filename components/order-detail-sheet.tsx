import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, View, Text, Pressable, Animated, StyleSheet, ScrollView, Dimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, getShadow, type ThemeColors } from "@/constants/theme";
import { setOrderGoodsLeft, type PendingOrder } from "@/lib/db";
import { sendGoodsLeft } from "@/lib/return-requests";
import { LeftDay } from "./left-day";
import { formatQty, goodsLabel, orderRef, orderTotal, getApprovalMap, PAYMENT, REASON_LABEL, SyncBadge } from "./order-card";
import { Divider, StatusPill, money } from "./moonrow";
import { ReturnRequestSheet } from "./return-request-sheet";

const SCREEN_HEIGHT = Dimensions.get("window").height;

export function OrderDetailSheet({
  order,
  onClose,
  onDiscard,
  onEdit,
  onChanged,
}: {
  order: PendingOrder | null;
  onClose: () => void;
  onDiscard: (clientId: string) => void;
  onEdit: (clientId: string) => void;
  /** The order changed here; reload the list. */
  onChanged: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const APPROVAL = useMemo(() => getApprovalMap(colors), [colors]);
  const [mounted, setMounted] = useState(false);
  const [returnSheetOpen, setReturnSheetOpen] = useState(false);
  const [leftAt, setLeftAt] = useState(() => new Date().toISOString());
  const [saving, setSaving] = useState(false);
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const lastOrder = useRef<PendingOrder | null>(null);

  useEffect(() => {
    if (order) {
      setLeftAt(new Date().toISOString());
      setMounted(true);
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 4 }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(translateY, { toValue: SCREEN_HEIGHT, duration: 220, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  if (!mounted) return null;

  // order may have just been cleared while the close animation plays —
  // keep rendering the last known order so content doesn't pop away early.
  const shown = order ?? lastOrder.current;
  if (order) lastOrder.current = order;
  if (!shown) return null;

  const canLeave = !shown.goodsLeftAt && shown.approvalStatus !== "rejected" && shown.status !== "syncing";

  async function recordGoodsLeft() {
    if (!shown) return;
    setSaving(true);
    try {
      const savedHere = await setOrderGoodsLeft(shown.clientId, leftAt);
      const result = savedHere
        ? { ok: true as const }
        : shown.serverId
          ? await sendGoodsLeft(shown.serverId, leftAt)
          : { ok: false as const, error: "This order is being sent. Try again in a moment." };
      if (!result.ok) {
        Alert.alert("Not recorded", result.error);
        return;
      }
      onChanged();
      onClose();
    } catch (err) {
      console.error("recordGoodsLeft: failed", err);
      Alert.alert("Not recorded", "Something went wrong on this phone. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const quantity = shown.items.reduce((sum, i) => sum + (i.finalQuantity ?? i.quantity), 0);
  const total = orderTotal(shown);
  const payment = PAYMENT[shown.paymentMethod];

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheet,
          getShadow(scheme).floating,
          { paddingBottom: insets.bottom + 16, transform: [{ translateY }] },
        ]}
      >
        <View style={styles.grabber} />

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <View style={styles.headerRow}>
            <Text style={styles.ref}>Order #{orderRef(shown.clientId)}</Text>
            <SyncBadge status={shown.status} />
          </View>

          <View>
            <Text style={styles.total} allowFontScaling={false}>
              {money(total)}
              <Text style={styles.totalCurrency}> ETB</Text>
            </Text>
            <Text style={styles.totalsSub}>
              {shown.items.length} item{shown.items.length !== 1 ? "s" : ""} · {formatQty(quantity)} m² total
            </Text>
          </View>

          {shown.status === "synced" && shown.approvalStatus && (
            <StatusPill
              label={
                APPROVAL[shown.approvalStatus].label +
                (shown.approvalStatus === "rejected" && shown.rejectionReason ? `: ${shown.rejectionReason}` : "")
              }
              color={APPROVAL[shown.approvalStatus].color}
              bg={APPROVAL[shown.approvalStatus].bg}
            />
          )}

          <View style={styles.infoCard}>
            <InfoRow icon={payment.icon} label="Payment" value={payment.label + (shown.bankAccount ? ` · ${shown.bankAccount}` : "")} />
            <Divider />
            <InfoRow
              icon="calendar-outline"
              label="Submitted"
              value={new Date(shown.createdAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            />
            {shown.approvalStatus !== "rejected" && (
              <>
                <Divider />
                <InfoRow icon="cube-outline" label="Goods" value={goodsLabel(shown)} />
              </>
            )}
            {shown.notes && (
              <>
                <Divider />
                <InfoRow icon="document-text-outline" label="Notes" value={shown.notes} />
              </>
            )}
          </View>

          <Text style={styles.sectionLabel}>Items ({shown.items.length})</Text>
          <View style={styles.infoCard}>
            {shown.items.map((line, i) => {
              const adjusted =
                (line.finalQuantity != null && line.finalQuantity !== line.quantity) ||
                (line.finalPriceAtSale != null && line.finalPriceAtSale !== line.priceAtSale);
              const finalQty = line.finalQuantity ?? line.quantity;
              const finalPrice = line.finalPriceAtSale ?? line.priceAtSale ?? 0;
              return (
                <View key={line.ceramicId}>
                  {i > 0 && <Divider />}
                  <View style={styles.itemRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.itemName}>{line.ceramicName}</Text>
                      <Text style={styles.itemPrice}>{money(finalPrice)} ETB / m²</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      {adjusted ? (
                        <Text style={styles.itemQty}>
                          <Text style={styles.itemQtyOriginal}>{formatQty(line.quantity)}</Text>{" "}
                          {formatQty(finalQty)} m²
                        </Text>
                      ) : (
                        <Text style={styles.itemQty}>{formatQty(line.quantity)} m²</Text>
                      )}
                      <Text style={styles.itemLineTotal}>{money(finalQty * finalPrice)} ETB</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          {canLeave && (
            <View style={{ gap: 10 }}>
              <LeftDay value={leftAt} onChange={setLeftAt} />
              <Pressable
                style={[styles.returnButton, saving && { opacity: 0.5 }]}
                onPress={recordGoodsLeft}
                disabled={saving}
                accessibilityRole="button"
              >
                <Ionicons name="checkmark-outline" size={16} color={colors.ink} />
                <Text style={styles.returnButtonText}>{saving ? "Saving…" : "Goods left the shop"}</Text>
              </Pressable>
            </View>
          )}

          {shown.status === "synced" && shown.goodsLeftAt && shown.serverId && (
            <Pressable style={styles.returnButton} onPress={() => setReturnSheetOpen(true)}>
              <Ionicons name="return-up-back-outline" size={16} color={colors.ink} />
              <Text style={styles.returnButtonText}>Request return</Text>
            </Pressable>
          )}

          {shown.status === "rejected" && (
            <>
              <Text style={styles.reason}>
                {REASON_LABEL[shown.failReason ?? ""] ?? "This order could not be synced."}
              </Text>
              <Pressable
                style={styles.returnButton}
                onPress={() => {
                  onEdit(shown.clientId);
                  onClose();
                }}
              >
                <Ionicons name="create-outline" size={16} color={colors.ink} />
                <Text style={styles.returnButtonText}>Edit and resend</Text>
              </Pressable>
              <Pressable
                style={styles.discardButton}
                onPress={() => {
                  onDiscard(shown.clientId);
                  onClose();
                }}
              >
                <Ionicons name="trash-outline" size={15} color={colors.danger} />
                <Text style={styles.discardButtonText}>Discard order</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </Animated.View>

      <ReturnRequestSheet
        orderServerId={shown.serverId}
        visible={returnSheetOpen}
        onClose={() => setReturnSheetOpen(false)}
        onSubmitted={() => {}}
      />
    </Modal>
  );
}

function InfoRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={15} color={colors.textMuted} />
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim },
    sheet: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      maxHeight: SCREEN_HEIGHT * 0.85,
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
    },
    grabber: {
      alignSelf: "center",
      width: 40,
      height: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.border,
      marginTop: 10,
    },
    content: { paddingHorizontal: 20, paddingTop: 14, gap: 14 },
    headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    ref: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textMuted },
    total: { fontFamily: fonts.semibold, fontSize: 30, color: colors.text },
    totalCurrency: { fontFamily: fonts.medium, fontSize: 15, color: colors.textMuted },
    totalsSub: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, marginTop: 2 },

    infoCard: { backgroundColor: colors.surfaceMuted, borderRadius: radius.lg, paddingHorizontal: 14 },
    infoRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 13 },
    infoLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, width: 82 },
    infoValue: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: colors.text },

    sectionLabel: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginTop: 6 },
    itemRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 13 },
    itemName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    itemPrice: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted, marginTop: 2 },
    itemQty: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    itemQtyOriginal: { textDecorationLine: "line-through", color: colors.textFaint, fontFamily: fonts.medium },
    itemLineTotal: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted, marginTop: 2 },

    returnButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 50,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.ink,
    },
    returnButtonText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },

    reason: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger },
    discardButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 50,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    discardButtonText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.danger },
  });
}
