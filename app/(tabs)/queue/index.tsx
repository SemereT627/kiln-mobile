import { useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { discardOrder, getSyncIssue, type PendingOrder, type SyncIssue } from "@/lib/db";
import { useOrders } from "@/hooks/use-orders";
import { useAuth } from "@/context/auth-context";
import { OrderCard, orderTotal } from "@/components/order-card";
import { OrderDetailSheet } from "@/components/order-detail-sheet";
import { OrderDateFilter, type DateFilter } from "@/components/order-date-filter";
import { Divider, IconChip, ScreenHeader, bothCalendars, money } from "@/components/moonrow";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, type ThemeColors } from "@/constants/theme";
import { groupOrdersByDate, type OrderDayGroup } from "@/lib/order-groups";
import { formatEthiopian } from "@/lib/ethiopian-calendar";

/** One row in the flat list below: today's cards render inline (most
 * common thing a seller checks, shouldn't cost an extra tap), every other
 * day collapses to a single compact row that pushes to /queue/[date]. */
type Row =
  | { kind: "summary" }
  | { kind: "order"; order: PendingOrder; index: number }
  | { kind: "day-row"; group: OrderDayGroup; first: boolean; last: boolean }
  | { kind: "earlier-label" };

export default function QueueScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { signOut } = useAuth();
  const { orders, loaded, refreshing, refresh, reload, lastSyncedAt } = useOrders();
  const [syncIssue, setSyncIssueState] = useState<SyncIssue | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<PendingOrder | null>(null);
  const [dateFilter, setDateFilter] = useState<DateFilter | null>(null);

  useFocusEffect(
    useCallback(() => {
      getSyncIssue().then(setSyncIssueState);
    }, []),
  );

  const filteredOrders = useMemo(() => {
    if (!dateFilter) return orders;
    const targetKey = dateFilter.date.toDateString();
    return orders.filter((o) => new Date(o.createdAt).toDateString() === targetKey);
  }, [orders, dateFilter]);

  const groups = useMemo(() => groupOrdersByDate(filteredOrders, new Date()), [filteredOrders]);
  const todayGroup = !dateFilter && groups[0]?.title === "Today" ? groups[0] : null;
  const otherGroups = todayGroup ? groups.slice(1) : groups;

  // The day shown inline: today, or the one picked in the date filter.
  const inlineOrders = useMemo(
    () => (dateFilter ? filteredOrders : (todayGroup?.data ?? [])),
    [dateFilter, filteredOrders, todayGroup],
  );
  const inlineTitle = dateFilter ? (groups[0]?.title ?? "Orders") : "Today";

  const rows: Row[] = useMemo(() => {
    const result: Row[] = [];
    if (inlineOrders.length > 0) result.push({ kind: "summary" });
    inlineOrders.forEach((order, index) => result.push({ kind: "order", order, index }));
    if (dateFilter) return result;
    if (otherGroups.length > 0) result.push({ kind: "earlier-label" });
    otherGroups.forEach((group, i) =>
      result.push({ kind: "day-row", group, first: i === 0, last: i === otherGroups.length - 1 }),
    );
    return result;
  }, [inlineOrders, otherGroups, dateFilter]);

  async function handleDiscard(clientId: string) {
    await discardOrder(clientId);
    await reload();
  }

  function handleEdit(clientId: string) {
    router.navigate({ pathname: "/(tabs)", params: { edit: clientId } });
  }

  async function handleRetrySync() {
    // Covers the common case (transient network blip, token already
    // refreshed) without forcing a full logout when that isn't necessary —
    // Log Out stays for when it actually is (dead refresh token).
    await refresh();
    setSyncIssueState(await getSyncIssue());
  }

  const now = new Date();

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Order Queue"
        subtitle={bothCalendars(now, formatEthiopian(now))}
        topInset={insets.top}
        right={<OrderDateFilter value={dateFilter} onChange={setDateFilter} />}
      />

      {loaded && !lastSyncedAt && (
        <View style={styles.issueBanner}>
          <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
          <Text style={styles.issueText}>Can't reach the server — showing what's saved on this device only.</Text>
        </View>
      )}

      {syncIssue && (
        <View style={styles.issueBanner}>
          <Ionicons name="warning-outline" size={16} color={colors.danger} />
          <Text style={styles.issueText}>{syncIssue.message}</Text>
          <Pressable style={styles.issueButtonOutline} onPress={handleRetrySync}>
            <Text style={styles.issueButtonOutlineText}>Retry</Text>
          </Pressable>
          <Pressable style={styles.issueButton} onPress={signOut}>
            <Text style={styles.issueButtonText}>Log out</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={rows}
        keyExtractor={(row) =>
          row.kind === "order"
            ? row.order.clientId
            : row.kind === "day-row"
              ? row.group.dateKey
              : row.kind
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primaryText}
            colors={[colors.primary]}
          />
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, flexGrow: 1 }}
        ListEmptyComponent={
          loaded ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="receipt-outline" size={40} color={colors.textFaint} />
              <Text style={styles.emptyTitle}>{dateFilter ? "No orders on this date" : "No orders yet"}</Text>
              <Text style={styles.emptySubtitle}>
                {dateFilter
                  ? "Try a different date, or clear the filter."
                  : "Orders you submit from Sell will show up here."}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          if (item.kind === "summary") {
            return (
              <DaySummary
                title={inlineTitle}
                orders={inlineOrders}
                syncedAt={lastSyncedAt}
              />
            );
          }
          if (item.kind === "order") {
            return (
              <OrderCard order={item.order} index={item.index} onPress={setSelectedOrder} onDiscard={handleDiscard} onEdit={handleEdit} />
            );
          }
          if (item.kind === "earlier-label") {
            return <Text style={styles.earlierLabel}>Earlier</Text>;
          }
          const dayTotal = item.group.data.reduce((s, o) => s + orderTotal(o), 0);
          return (
            <Pressable
              style={({ pressed }) => [
                styles.dayRow,
                item.first && styles.dayRowFirst,
                item.last && styles.dayRowLast,
                pressed && styles.dayRowPressed,
              ]}
              onPress={() => router.push(`/queue/${encodeURIComponent(item.group.dateKey)}`)}
            >
              {!item.first && <Divider />}
              <View style={styles.dayRowInner}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.dayRowTitle} numberOfLines={1}>
                    {item.group.title}
                  </Text>
                  <Text style={styles.dayRowSub} numberOfLines={1}>
                    {formatEthiopian(new Date(item.group.dateKey))} · {item.group.data.length} order
                    {item.group.data.length !== 1 ? "s" : ""}
                  </Text>
                </View>
                <Text style={styles.dayRowTotal}>{money(dayTotal)}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Pressable>
          );
        }}
      />

      <OrderDetailSheet order={selectedOrder} onClose={() => setSelectedOrder(null)} onDiscard={handleDiscard} onEdit={handleEdit} onChanged={refresh} />
    </View>
  );
}

/** "Today" card: the day's total and its approval split, from the same
 * order list the cards below render (admin's final qty/price where set). */
function DaySummary({
  title,
  orders,
  syncedAt,
}: {
  title: string;
  orders: PendingOrder[];
  syncedAt: Date | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const total = orders.reduce((s, o) => s + orderTotal(o), 0);
  // Not-yet-synced orders have no approval status yet; they're awaiting too.
  const awaiting = orders.filter((o) => o.approvalStatus === "pending" || !o.approvalStatus).length;
  const approved = orders.filter((o) => o.approvalStatus === "approved").length;
  const rejected = orders.filter((o) => o.approvalStatus === "rejected").length;
  const cols = [
    { label: "Not checked", value: awaiting, color: colors.ink },
    { label: "Checked", value: approved, color: colors.chartApproved },
    { label: "Rejected", value: rejected, color: colors.chartRejected },
  ];

  return (
    <View style={styles.summary}>
      <View style={styles.summaryHead}>
        <IconChip icon="receipt-outline" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.summaryTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.summarySub} numberOfLines={1}>
            {orders.length} order{orders.length !== 1 ? "s" : ""}
            {syncedAt
              ? ` · synced ${syncedAt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
              : ""}
          </Text>
        </View>
        <Text style={styles.summaryTotal} numberOfLines={1}>
          {money(total)}
          <Text style={styles.summaryUnit}> ETB</Text>
        </Text>
      </View>
      <View style={styles.statCols}>
        {cols.map((c, i) => (
          <View key={c.label} style={[styles.statCol, i === 1 && styles.statColMiddle]}>
            <Text style={styles.statLabel}>{c.label}</Text>
            <Text style={styles.statValue}>{c.value}</Text>
            <View style={[styles.statBar, { backgroundColor: c.color }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    issueBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.dangerSoft,
      borderRadius: radius.lg,
      marginHorizontal: 16,
      marginBottom: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    issueText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.danger },
    issueButton: {
      backgroundColor: colors.danger,
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      height: 30,
      justifyContent: "center",
    },
    issueButtonText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.surface },
    issueButtonOutline: {
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      height: 30,
      justifyContent: "center",
    },
    issueButtonOutlineText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.danger },

    emptyWrap: { alignItems: "center", paddingHorizontal: 32, gap: 4, flex: 1, justifyContent: "center" },
    emptyTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text, marginTop: 12 },
    emptySubtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, textAlign: "center" },

    summary: { backgroundColor: colors.surface, borderRadius: radius.card, paddingTop: 16, marginBottom: 12, overflow: "hidden" },
    summaryHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
    summaryTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
    summarySub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
    summaryTotal: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 18, color: colors.text },
    summaryUnit: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },
    statCols: { flexDirection: "row", marginTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
    statCol: { flex: 1, alignItems: "center", paddingTop: 12, paddingBottom: 10 },
    statColMiddle: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
    statLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.text },
    statValue: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    statBar: { marginTop: 6, width: 16, height: 2, borderRadius: radius.pill },

    earlierLabel: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: colors.textMuted,
      marginTop: 4,
      marginBottom: 8,
      marginLeft: 4,
    },
    dayRow: { backgroundColor: colors.surface, paddingHorizontal: 16 },
    dayRowFirst: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
    dayRowLast: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
    dayRowPressed: { backgroundColor: colors.surfaceMuted },
    dayRowInner: { flexDirection: "row", alignItems: "center", gap: 12, height: 64 },
    dayRowTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    dayRowSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginTop: 2 },
    dayRowTotal: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  });
}
