import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, Modal, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/context/theme-context";
import { fonts, radius, type ThemeColors } from "@/constants/theme";
import { PillTabs } from "@/components/moonrow";
import {
  ETH_MONTHS,
  daysInEthiopianMonth,
  toEthiopian,
  toGregorian,
} from "@/lib/ethiopian-calendar";

const GREGORIAN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type Calendar = "gregorian" | "ethiopian";

const CALENDARS = [
  { value: "gregorian", label: "Gregorian" },
  { value: "ethiopian", label: "Ethiopian" },
] as const;

export type DateFilter = { date: Date; calendar: Calendar };

function daysInGregorianMonth(year: number, month: number): number {
  // month is 1-indexed; day 0 of next month = last day of this month.
  return new Date(year, month, 0).getDate();
}

/** Clamps `day` into [1, max] — used whenever year/month changes shrink
 * the valid day range (e.g. switching to Pagume, or February). */
function clampDay(day: number, max: number): number {
  return Math.min(Math.max(day, 1), max);
}

export function OrderDateFilter({
  value,
  onChange,
}: {
  value: DateFilter | null;
  onChange: (filter: DateFilter | null) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);

  const [calendar, setCalendar] = useState<Calendar>(value?.calendar ?? "gregorian");
  const [year, setYear] = useState(0);
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);

  function openModal() {
    const base = value?.date ?? new Date();
    const cal = value?.calendar ?? "gregorian";
    setCalendar(cal);
    if (cal === "ethiopian") {
      const eth = toEthiopian(base);
      setYear(eth.year);
      setMonth(eth.month);
      setDay(eth.day);
    } else {
      setYear(base.getFullYear());
      setMonth(base.getMonth() + 1);
      setDay(base.getDate());
    }
    setOpen(true);
  }

  // Re-derive y/m/d when the calendar toggle changes mid-modal, so the
  // picker always shows the same underlying day in the newly chosen system.
  function switchCalendar(next: Calendar) {
    if (next === calendar) return;
    const currentGregorian =
      calendar === "gregorian" ? new Date(year, month - 1, day) : toGregorian({ year, month, day });
    if (next === "ethiopian") {
      const eth = toEthiopian(currentGregorian);
      setYear(eth.year);
      setMonth(eth.month);
      setDay(eth.day);
    } else {
      setYear(currentGregorian.getFullYear());
      setMonth(currentGregorian.getMonth() + 1);
      setDay(currentGregorian.getDate());
    }
    setCalendar(next);
  }

  const maxDay =
    calendar === "ethiopian" ? daysInEthiopianMonth(year, month) : daysInGregorianMonth(year, month);
  const monthNames = calendar === "ethiopian" ? ETH_MONTHS : GREGORIAN_MONTHS;
  const monthCount = calendar === "ethiopian" ? 13 : 12;

  function stepYear(delta: number) {
    setYear((y) => y + delta);
  }
  function stepMonth(delta: number) {
    setMonth((m) => {
      let next = m + delta;
      if (next < 1) next = monthCount;
      if (next > monthCount) next = 1;
      return next;
    });
  }
  function stepDay(delta: number) {
    setDay((d) => clampDay(d + delta, maxDay));
  }

  useEffect(() => {
    setDay((d) => clampDay(d, maxDay));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxDay]);

  function apply() {
    const gregorian = calendar === "ethiopian" ? toGregorian({ year, month, day }) : new Date(year, month - 1, day);
    onChange({ date: gregorian, calendar });
    setOpen(false);
  }

  function clear() {
    onChange(null);
    setOpen(false);
  }

  const insets = useSafeAreaInsets();

  return (
    <>
      {value ? (
        <View style={styles.activeChip}>
          <Pressable style={styles.activeChipMain} onPress={openModal} accessibilityLabel="Change date filter">
            <Ionicons name="calendar-outline" size={15} color={colors.onInk} />
            <Text style={styles.activeChipText} numberOfLines={1}>
              {describeFilter(value)}
            </Text>
          </Pressable>
          <Pressable onPress={() => onChange(null)} hitSlop={8} accessibilityLabel="Clear date filter">
            <Ionicons name="close-circle" size={18} color={colors.onInk} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={styles.iconButton}
          onPress={openModal}
          accessibilityRole="button"
          accessibilityLabel="Filter by date"
        >
          <Ionicons name="calendar-outline" size={20} color={colors.text} />
        </Pressable>
      )}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Close" />
          <View style={[styles.card, { paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.handle} />
            <Text style={styles.title}>Filter by date</Text>

            <PillTabs options={CALENDARS} value={calendar} onChange={switchCalendar} />

            <View style={styles.pickerRow}>
              <PickerColumn label="Day" value={String(day)} onDec={() => stepDay(-1)} onInc={() => stepDay(1)} />
              <PickerColumn
                label="Month"
                value={monthNames[month - 1] ?? String(month)}
                onDec={() => stepMonth(-1)}
                onInc={() => stepMonth(1)}
              />
              <PickerColumn label="Year" value={String(year)} onDec={() => stepYear(-1)} onInc={() => stepYear(1)} />
            </View>

            <View style={styles.actions}>
              <Pressable style={[styles.button, styles.buttonOutline]} onPress={clear}>
                <Text style={styles.buttonOutlineText}>Clear</Text>
              </Pressable>
              <Pressable style={[styles.button, styles.buttonPrimary]} onPress={apply}>
                <Text style={styles.buttonPrimaryText}>Apply</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function describeFilter(filter: DateFilter): string {
  if (filter.calendar === "ethiopian") {
    const eth = toEthiopian(filter.date);
    return `${ETH_MONTHS[eth.month - 1]} ${eth.day}, ${eth.year}`;
  }
  return filter.date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function PickerColumn({
  label,
  value,
  onDec,
  onInc,
}: {
  label: string;
  value: string;
  onDec: () => void;
  onInc: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.pickerColumn}>
      <Text style={styles.pickerLabel}>{label}</Text>
      <Pressable style={styles.pickerStepper} onPress={onInc} hitSlop={6} accessibilityLabel={`Next ${label}`}>
        <Ionicons name="chevron-up" size={18} color={colors.text} />
      </Pressable>
      <Text style={styles.pickerValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Pressable style={styles.pickerStepper} onPress={onDec} hitSlop={6} accessibilityLabel={`Previous ${label}`}>
        <Ionicons name="chevron-down" size={18} color={colors.text} />
      </Pressable>
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    iconButton: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    activeChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 40,
      paddingLeft: 14,
      paddingRight: 10,
      borderRadius: radius.pill,
      backgroundColor: colors.ink,
      maxWidth: 190,
    },
    activeChipMain: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
    activeChipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.onInk, flexShrink: 1 },
    overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
    card: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      paddingHorizontal: 20,
      paddingTop: 10,
      gap: 18,
    },
    handle: { alignSelf: "center", width: 40, height: 5, borderRadius: radius.pill, backgroundColor: colors.border },
    title: { fontFamily: fonts.semibold, fontSize: 19, color: colors.text },
    pickerRow: { flexDirection: "row", gap: 12 },
    pickerColumn: { flex: 1, alignItems: "center", gap: 8 },
    pickerLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },
    pickerStepper: {
      width: 44,
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
    },
    pickerValue: {
      fontFamily: fonts.semibold,
      fontSize: 16,
      color: colors.text,
      minHeight: 22,
      textAlign: "center",
    },
    actions: { flexDirection: "row", gap: 10 },
    button: { flex: 1, height: 52, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
    buttonPrimary: { backgroundColor: colors.primary },
    buttonPrimaryText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.onPrimary },
    buttonOutline: { borderWidth: 1, borderColor: colors.ink },
    buttonOutlineText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink },
  });
}
