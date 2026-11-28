import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, type ThemeColors } from "@/constants/theme";
import { fetchOrderDetail, submitReturnRequest, type OrderDetail } from "@/lib/return-requests";
import { formatQty } from "./order-card";
import { DashedLine } from "./moonrow";

/** How much of an item is still eligible for a *new* return request right
 * now: ordered minus already-returned minus already-pending-requested
 * (across every request, not just this seller's — mirrors the server's own
 * trg_check_return_request_quantity cap, computed here just for display). */
function remainingReturnable(item: OrderDetail["items"][number], detail: OrderDetail): number {
  const pendingRequested = detail.returnRequests
    .filter((rr) => rr.status === "pending")
    .flatMap((rr) => rr.items)
    .filter((ri) => ri.orderItemId === item.id)
    .reduce((sum, ri) => sum + ri.quantity, 0);
  return item.quantity - item.returnedQuantity - pendingRequested;
}

export function ReturnRequestSheet({
  orderServerId,
  visible,
  onClose,
  onSubmitted,
}: {
  orderServerId: string | null;
  visible: boolean;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !orderServerId) return;
    setLoading(true);
    setError(null);
    setQuantities({});
    setNotes("");
    fetchOrderDetail(orderServerId).then((d) => {
      setDetail(d);
      setLoading(false);
      if (!d) setError("Couldn't load this order. Check your connection and try again.");
    });
  }, [visible, orderServerId]);

  async function handleSubmit() {
    if (!orderServerId) return;
    const items = Object.entries(quantities)
      .map(([orderItemId, qty]) => ({ orderItemId, quantity: Number(qty) }))
      .filter((i) => i.quantity > 0);
    if (items.length === 0) return;

    setSubmitting(true);
    setError(null);
    const result = await submitReturnRequest(orderServerId, items, notes.trim() || null);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSubmitted();
    onClose();
  }

  const hasSelection = Object.values(quantities).some((v) => Number(v) > 0);
  const returnable = detail ? detail.items.filter((item) => remainingReturnable(item, detail) > 0) : [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <KeyboardAvoidingView
        style={[styles.container, { paddingTop: insets.top }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={styles.header}>
          <Pressable style={styles.backButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Request return</Text>
        </View>

        {loading ? (
          <View style={styles.centerFill}>
            <ActivityIndicator color={colors.primaryText} />
          </View>
        ) : !detail ? (
          <View style={styles.centerFill}>
            <Ionicons name="cloud-offline-outline" size={32} color={colors.textFaint} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Text style={styles.sectionLabel}>Select items to return</Text>
              <View style={styles.card}>
                {returnable.map((item, i) => (
                  <View key={item.id}>
                    {i > 0 && <DashedLine />}
                    <View style={styles.itemRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.itemName}>{item.productName}</Text>
                        <Text style={styles.itemMeta}>
                          Up to {formatQty(remainingReturnable(item, detail))} {item.measurementUnit} returnable
                        </Text>
                      </View>
                      <TextInput
                        style={styles.qtyInput}
                        placeholder="0"
                        placeholderTextColor={colors.textFaint}
                        keyboardType="decimal-pad"
                        value={quantities[item.id] ?? ""}
                        onChangeText={(v) => setQuantities((prev) => ({ ...prev, [item.id]: v }))}
                        accessibilityLabel={`Return quantity for ${item.productName}`}
                      />
                    </View>
                  </View>
                ))}
                {returnable.length === 0 && (
                  <Text style={styles.emptyText}>
                    Nothing left to return on this order — every item is already returned or has a pending return
                    request.
                  </Text>
                )}
              </View>

              <Text style={styles.sectionLabel}>Notes (optional)</Text>
              <TextInput
                style={styles.notesInput}
                placeholder="Reason for the return..."
                placeholderTextColor={colors.textFaint}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={3}
              />

              {detail.returnRequests.length > 0 && (
                <>
                  <Text style={styles.sectionLabel}>Previous requests</Text>
                  <View style={styles.card}>
                    {detail.returnRequests.map((rr, i) => (
                      <View key={rr.id}>
                        {i > 0 && <DashedLine />}
                        <View style={styles.historyRow}>
                          <Text style={styles.historyStatus}>
                            {rr.status === "pending"
                              ? "Awaiting approval"
                              : rr.status === "approved"
                                ? "Approved"
                                : `Rejected: ${rr.rejectionReason ?? ""}`}
                          </Text>
                          <Text style={styles.historyMeta}>{new Date(rr.createdAt).toLocaleDateString()}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              )}

              {error && <Text style={styles.errorInline}>{error}</Text>}
            </ScrollView>

            <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
              <Pressable
                style={[styles.submitButton, (!hasSelection || submitting) && styles.submitButtonDisabled]}
                disabled={!hasSelection || submitting}
                onPress={handleSubmit}
              >
                <Text style={styles.submitButtonText}>{submitting ? "Submitting…" : "Submit return request"}</Text>
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    backButton: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    title: { fontFamily: fonts.bold, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
    centerFill: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 20 },
    errorText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, textAlign: "center" },
    errorInline: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, marginTop: 12 },
    content: { paddingHorizontal: 16, paddingBottom: 20, gap: 10 },
    sectionLabel: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginTop: 6, marginLeft: 4 },
    card: { backgroundColor: colors.surface, borderRadius: radius.card, paddingHorizontal: 16 },
    itemRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    itemName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    itemMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
    qtyInput: {
      width: 84,
      height: 44,
      borderRadius: radius.pill,
      paddingHorizontal: 14,
      textAlign: "right",
      fontFamily: fonts.monoSemibold,
      fontSize: 15,
      color: colors.text,
      backgroundColor: colors.surfaceMuted,
    },
    emptyText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, paddingVertical: 14 },
    notesInput: {
      borderRadius: radius.card,
      padding: 14,
      minHeight: 84,
      textAlignVertical: "top",
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    historyRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 12 },
    historyStatus: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.text },
    historyMeta: { fontFamily: fonts.mono, fontSize: 12, color: colors.textMuted },
    footer: { paddingHorizontal: 16, paddingTop: 8 },
    submitButton: {
      height: 56,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    submitButtonDisabled: { opacity: 0.5 },
    submitButtonText: { fontFamily: fonts.semibold, fontSize: 16, color: "#fff" },
  });
}
