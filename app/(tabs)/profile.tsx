import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet, ScrollView, RefreshControl, Switch } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/auth-context";
import { useTheme } from "@/context/theme-context";
import { supabase } from "@/lib/supabase";
import { useOrders } from "@/hooks/use-orders";
import { orderTotal } from "@/components/order-card";
import { HalfGauge } from "@/components/half-gauge";
import { DashedLine, IconChip, PillTabs, ScreenHeader, money } from "@/components/moonrow";
import { fonts, radius, type ThemeColors } from "@/constants/theme";

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  seller: "Seller",
  viewer: "Viewer",
};

function initialsFrom(name: string | null, email: string | undefined) {
  const source = (name || email || "?").trim();
  return source
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

type Period = "month" | "all";

const PERIODS = [
  { value: "month", label: "Month" },
  { value: "all", label: "All time" },
] as const;

function formatMemberSince(iso: string | undefined) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { colors, scheme, toggleTheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { session, signOut } = useAuth();
  const [fullName, setFullName] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { orders, refresh: refreshOrders, loaded: ordersLoaded, lastSyncedAt } = useOrders();

  const [period, setPeriod] = useState<Period>("month");

  // Counts grow without bound, so default to this month and keep all-time
  // one tap away. Approved value uses the admin's final qty/price if changed.
  const stats = useMemo(() => {
    const now = new Date();
    const scoped =
      period === "all"
        ? orders
        : orders.filter((o) => {
            const d = new Date(o.createdAt);
            return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
          });
    const approvedOrders = scoped.filter((o) => o.approvalStatus === "approved");
    return {
      total: scoped.length,
      // Not-yet-synced orders have no approval status yet; they're pending too.
      pending: scoped.filter((o) => o.approvalStatus === "pending" || !o.approvalStatus).length,
      approved: approvedOrders.length,
      rejected: scoped.filter((o) => o.approvalStatus === "rejected").length,
      approvedValue: approvedOrders.reduce((sum, o) => sum + orderTotal(o), 0),
    };
  }, [orders, period]);

  const statusCols = [
    { key: "approved", label: "Approved", count: stats.approved, color: colors.chartApproved },
    { key: "pending", label: "Pending", count: stats.pending, color: colors.ink },
    { key: "rejected", label: "Rejected", count: stats.rejected, color: colors.chartRejected },
  ];

  const loadProfile = useCallback(async () => {
    if (!session) return;
    setLoadError(false);
    const { data, error } = await supabase
      .from("user_profiles")
      .select("full_name, role")
      .eq("id", session.user.id)
      .single();
    if (error) {
      setLoadError(true);
    } else {
      setFullName(data?.full_name ?? null);
      setRole(data?.role ?? null);
    }
    setLoading(false);
  }, [session]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const [refreshing, setRefreshing] = useState(false);
  async function handleRefresh() {
    setRefreshing(true);
    await Promise.all([loadProfile(), refreshOrders()]);
    setRefreshing(false);
  }

  const initials = initialsFrom(fullName, session?.user.email);
  const memberSince = formatMemberSince(session?.user.created_at);

  return (
    <View style={styles.container}>
      <ScreenHeader title="Profile" topInset={insets.top} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primaryText}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {loading ? (
              <>
                <View style={[styles.skeletonLine, { width: 140, height: 18 }]} />
                <View style={[styles.skeletonLine, { width: 180, height: 12, marginTop: 8 }]} />
              </>
            ) : loadError ? (
              <>
                <Text style={styles.name} numberOfLines={1}>
                  {session?.user.email}
                </Text>
                <Pressable style={styles.retryInline} onPress={loadProfile} hitSlop={8}>
                  <Ionicons name="refresh" size={13} color={colors.primaryText} />
                  <Text style={styles.retryInlineText}>Couldn't load your details — tap to retry</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>
                    {fullName || "Unnamed"}
                  </Text>
                  {role && (
                    <View style={styles.roleBadge}>
                      <Text style={styles.roleText}>{ROLE_LABEL[role] ?? role}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.email} numberOfLines={1}>
                  {session?.user.email}
                </Text>
              </>
            )}
          </View>
        </View>

        {ordersLoaded && !lastSyncedAt && (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={14} color={colors.danger} />
            <Text style={styles.offlineBannerText}>
              Can't reach the server — counts below are from this device only.
            </Text>
          </View>
        )}

        <View style={styles.statsCard}>
          <View style={styles.cardHead}>
            <IconChip icon="speedometer-outline" />
            <Text style={styles.cardHeadTitle}>My orders</Text>
            <PillTabs options={PERIODS} value={period} onChange={setPeriod} size="sm" />
          </View>

          <View style={{ marginTop: 20 }}>
            <HalfGauge
              segments={statusCols.map((c) => ({ value: c.count, color: c.color }))}
              total={stats.total}
              label={stats.total === 1 ? "Order" : "Orders"}
            />
          </View>

          <View style={styles.statCols}>
            {statusCols.map((c, i) => (
              <View key={c.key} style={[styles.statCol, i === 1 && styles.statColMiddle]}>
                <Text style={styles.statLabel}>{c.label}</Text>
                <Text style={styles.statValue}>{c.count.toLocaleString("en-US")}</Text>
                <View style={[styles.statBar, { backgroundColor: c.color }]} />
              </View>
            ))}
          </View>

          <View style={styles.valueStrip}>
            <Text style={styles.valueLabel}>Approved sales</Text>
            <Text style={styles.valueAmount} numberOfLines={1} adjustsFontSizeToFit>
              {money(stats.approvedValue)}
              <Text style={styles.valueUnit}> ETB</Text>
            </Text>
          </View>
        </View>

        <View style={styles.infoCard}>
          {memberSince && (
            <>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Member since</Text>
                <Text style={styles.infoValue}>{memberSince}</Text>
              </View>
              <DashedLine />
            </>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Last synced</Text>
            <Text style={styles.infoValue}>
              {lastSyncedAt
                ? lastSyncedAt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
                : "Not yet"}
            </Text>
          </View>
          <DashedLine />
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Dark theme</Text>
            <Switch
              value={scheme === "dark"}
              onValueChange={toggleTheme}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor="#fff"
              accessibilityLabel="Dark theme"
            />
          </View>
        </View>

        <Pressable style={styles.signOutButton} onPress={signOut}>
          <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: 16, paddingBottom: 20, gap: 12 },

    profileCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 16,
      borderRadius: radius.card,
      backgroundColor: colors.surface,
    },
    avatar: {
      width: 56,
      height: 56,
      borderRadius: radius.pill,
      backgroundColor: colors.ink,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: { fontFamily: fonts.semibold, fontSize: 18, color: colors.onInk },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    name: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
    email: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, marginTop: 3 },
    roleBadge: {
      height: 22,
      paddingHorizontal: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      justifyContent: "center",
    },
    roleText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.onPrimarySoft },
    skeletonLine: { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm },
    retryInline: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
    retryInlineText: { fontFamily: fonts.medium, fontSize: 12, color: colors.primaryText },

    offlineBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.dangerSoft,
      borderRadius: radius.lg,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    offlineBannerText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.danger },

    statsCard: { backgroundColor: colors.surface, borderRadius: radius.card, paddingTop: 16, overflow: "hidden" },
    cardHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
    cardHeadTitle: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
    statCols: { flexDirection: "row", marginTop: 18, borderTopWidth: 1, borderTopColor: colors.border },
    statCol: { flex: 1, alignItems: "center", paddingTop: 12, paddingBottom: 10 },
    statColMiddle: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
    statLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.text },
    statValue: { fontFamily: fonts.monoSemibold, fontSize: 15, color: colors.text },
    statBar: { marginTop: 6, width: 16, height: 2, borderRadius: radius.pill },
    valueStrip: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      backgroundColor: colors.surfaceMuted,
    },
    valueLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
    valueAmount: { flexShrink: 1, fontFamily: fonts.monoSemibold, fontSize: 18, color: colors.text },
    valueUnit: { fontFamily: fonts.mono, fontSize: 12, color: colors.textMuted },

    infoCard: { backgroundColor: colors.surface, borderRadius: radius.card, paddingHorizontal: 16 },
    infoRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52, gap: 12 },
    infoLabel: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
    infoValue: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text, textAlign: "right" },

    signOutButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 48,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    signOutText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.danger },
  });
}
