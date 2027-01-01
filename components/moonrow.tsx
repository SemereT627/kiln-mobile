import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/theme-context";
import { fonts, radius } from "@/constants/theme";

/** Thin line between rows. */
export function Divider({ style }: { style?: ViewStyle }) {
  const { colors } = useTheme();
  return <View style={[{ height: 1, backgroundColor: colors.border }, style]} />;
}

/** Page title + muted subtitle, with an optional control on the right. */
export function ScreenHeader({
  title,
  subtitle,
  right,
  topInset,
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  topInset: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: topInset + 12, paddingBottom: 12 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 23, color: colors.text, letterSpacing: -0.7 }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, marginTop: 2 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** "Hidar 19, 2019 E.C. · Fri 28 Nov" — both calendars, like the web. */
export function bothCalendars(date: Date, ethiopian: string) {
  return `${ethiopian} · ${date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}`;
}

/** 1,234.50 — totals and line amounts. */
export function money(n: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Small soft square holding a card's icon. */
export function IconChip({ icon, size = 32 }: { icon: keyof typeof Ionicons.glyphMap; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.sm,
        backgroundColor: colors.primarySoft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={size * 0.55} color={colors.primaryText} />
    </View>
  );
}

/** Grey track with a white selected option (payment, period, calendar). */
export function PillTabs<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  style,
}: {
  options: readonly { value: T; label: string }[];
  /** Undefined: nothing chosen yet. */
  value: T | undefined;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const height = size === "sm" ? 30 : 40;
  return (
    <View
      accessibilityRole="tablist"
      style={[
        { flexDirection: "row", padding: 3, borderRadius: 11, backgroundColor: colors.surfaceMuted },
        style,
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={{
              flex: size === "sm" ? undefined : 1,
              height,
              paddingHorizontal: size === "sm" ? 12 : 8,
              borderRadius: 9,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? colors.surface : "transparent",
              elevation: active ? 1 : 0,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: active ? fonts.semibold : fonts.medium,
                fontSize: size === "sm" ? 12 : 14,
                color: active ? colors.text : colors.textMuted,
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Soft-coloured status pill (stock level, approval, sync state). */
export function StatusPill({
  label,
  color,
  bg,
  icon,
}: {
  label: string;
  color: string;
  bg: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View style={[pillStyles.pill, { backgroundColor: bg }]}>
      {icon && <Ionicons name={icon} size={13} color={color} />}
      <Text
        numberOfLines={1}
        style={[pillStyles.text, { color, fontFamily: fonts.semibold }]}
      >
        {label}
      </Text>
    </View>
  );
}

const pillStyles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    height: 24,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    flexShrink: 1,
  },
  text: { fontSize: 12, flexShrink: 1 },
});
