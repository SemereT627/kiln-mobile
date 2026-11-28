import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/theme-context";
import { fonts, radius } from "@/constants/theme";

/** Dashed row divider like the web's tables. A one-sided dashed border draws
 * solid on Android, so this clips a fully bordered box to its top edge. */
export function DashedLine({ style }: { style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View style={[{ height: 1, overflow: "hidden" }, style]}>
      <View
        style={{ height: 2, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", borderRadius: 1 }}
      />
    </View>
  );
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
        <Text style={{ fontFamily: fonts.bold, fontSize: 24, color: colors.text, letterSpacing: -0.4 }} numberOfLines={1}>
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

/** Round navy chip holding a card's icon (the web's DashCard header). */
export function IconChip({ icon, size = 32 }: { icon: keyof typeof Ionicons.glyphMap; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        backgroundColor: colors.ink,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={size / 2} color={colors.onInk} />
    </View>
  );
}

/** Grey pill track with a navy selected pill (payment, period, calendar). */
export function PillTabs<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  style,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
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
        { flexDirection: "row", padding: size === "sm" ? 3 : 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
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
              borderRadius: radius.pill,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? colors.ink : "transparent",
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: active ? fonts.semibold : fonts.medium,
                fontSize: size === "sm" ? 12 : 14,
                color: active ? colors.onInk : colors.text,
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
  mono,
}: {
  label: string;
  color: string;
  bg: string;
  icon?: keyof typeof Ionicons.glyphMap;
  mono?: boolean;
}) {
  return (
    <View style={[pillStyles.pill, { backgroundColor: bg }]}>
      {icon && <Ionicons name={icon} size={13} color={color} />}
      <Text
        numberOfLines={1}
        style={[pillStyles.text, { color, fontFamily: mono ? fonts.monoSemibold : fonts.semibold }]}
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
