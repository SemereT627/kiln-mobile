import { useMemo, useState } from "react";
import { View, Text, FlatList, Pressable, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { discardOrder, type PendingOrder } from "@/lib/db";
import { useOrders } from "@/hooks/use-orders";
import { OrderCard, orderTotal } from "@/components/order-card";
import { OrderDetailSheet } from "@/components/order-detail-sheet";
import { money } from "@/components/moonrow";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, type ThemeColors } from "@/constants/theme";
import { groupOrdersByDate } from "@/lib/order-groups";
import { formatEthiopian } from "@/lib/ethiopian-calendar";

/** A single earlier day's orders, pushed from the day list at /queue. Reuses
 * the same order data/merge logic as the day list — filtered down to one
 * day — rather than threading the day's orders through as a route param. */
export default function QueueDayScreen() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { orders, reload, refresh } = useOrders();
  const [selectedOrder, setSelectedOrder] = useState<PendingOrder | null>(null);

  const group = useMemo(() => {
    const groups = groupOrdersByDate(orders, new Date());
    return groups.find((g) => g.dateKey === date) ?? null;
  }, [orders, date]);

  const dayOrders = group?.data ?? [];
  const dayTotal = dayOrders.reduce((s, o) => s + orderTotal(o), 0);

  async function handleDiscard(clientId: string) {
    await discardOrder(clientId);
    await reload();
  }

  function handleEdit(clientId: string) {
    router.navigate({ pathname: "/(tabs)", params: { edit: clientId } });
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {group?.title ?? "Orders"}
          </Text>
          {date && (
            <Text style={styles.headerSub} numberOfLines={1}>
              {formatEthiopian(new Date(date))}
              {dayOrders.length > 0 ? ` · ${dayOrders.length} order${dayOrders.length !== 1 ? "s" : ""}` : ""}
            </Text>
          )}
        </View>
        {dayOrders.length > 0 && (
          <Text style={styles.headerTotal} numberOfLines={1}>
            {money(dayTotal)}
            <Text style={styles.headerUnit}> ETB</Text>
          </Text>
        )}
      </View>

      <FlatList
        data={dayOrders}
        keyExtractor={(o) => o.clientId}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Ionicons name="receipt-outline" size={40} color={colors.textFaint} />
            <Text style={styles.emptyTitle}>No orders on this day</Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <OrderCard order={item} index={index} onPress={setSelectedOrder} onDiscard={handleDiscard} onEdit={handleEdit} />
        )}
      />

      <OrderDetailSheet order={selectedOrder} onClose={() => setSelectedOrder(null)} onDiscard={handleDiscard} onEdit={handleEdit} onChanged={refresh} />
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 12 },
    backButton: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
    headerSub: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, marginTop: 2 },
    headerTotal: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
    headerUnit: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },
    emptyWrap: { alignItems: "center", paddingHorizontal: 32, gap: 4, flex: 1, justifyContent: "center" },
    emptyTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginTop: 12 },
  });
}
