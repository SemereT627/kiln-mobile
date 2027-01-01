import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/theme-context";
import { fonts, radius } from "@/constants/theme";

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Moves a leaving time by whole days. Today means now; an earlier day has no
 * known time, so noon keeps it on that day. */
function moveDay(leftAt: string, days: number) {
  const day = new Date(leftAt);
  day.setDate(day.getDate() + days);
  if (startOfDay(day) >= startOfDay(new Date())) return new Date().toISOString();
  day.setHours(12, 0, 0, 0);
  return day.toISOString();
}

/** Picks the day the goods left, one day at a time, never in the future. */
export function LeftDay({ value, onChange }: { value: string; onChange: (leftAt: string) => void }) {
  const { colors } = useTheme();
  const day = new Date(value);
  const daysAgo = Math.round((startOfDay(new Date()) - startOfDay(day)) / 86_400_000);
  const date = day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const label = daysAgo <= 0 ? "Today" : daysAgo === 1 ? "Yesterday" : date;

  const step = (icon: "chevron-back" | "chevron-forward", text: string, days: number, disabled: boolean) => (
    <Pressable
      onPress={() => onChange(moveDay(value, days))}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ disabled }}
      style={{
        width: 44,
        height: 44,
        borderRadius: radius.pill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.surface,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={18} color={colors.text} />
    </Pressable>
  );

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        padding: 4,
        borderRadius: radius.pill,
        backgroundColor: colors.surfaceMuted,
      }}
    >
      {step("chevron-back", "Day before", -1, false)}
      <Text style={{ flex: 1, textAlign: "center", fontFamily: fonts.medium, fontSize: 14, color: colors.text }}>
        Left: {label}
      </Text>
      {step("chevron-forward", "Day after", 1, daysAgo <= 0)}
    </View>
  );
}
