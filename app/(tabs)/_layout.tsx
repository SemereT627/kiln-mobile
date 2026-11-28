import { useCallback, useEffect, useMemo, useRef, type ComponentProps } from "react";
import { View, ActivityIndicator, Animated, Easing, Pressable, Text, StyleSheet } from "react-native";
import { Redirect, Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/auth-context";
import { useAutoSync } from "@/hooks/use-auto-sync";
import { useTheme } from "@/context/theme-context";
import { fonts, getShadow, radius, type ThemeColors } from "@/constants/theme";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const TABS: Record<
  string,
  { label: string; icon: keyof typeof Ionicons.glyphMap; iconActive: keyof typeof Ionicons.glyphMap }
> = {
  index: { label: "Sell", icon: "storefront-outline", iconActive: "storefront" },
  queue: { label: "Queue", icon: "receipt-outline", iconActive: "receipt" },
  profile: { label: "Profile", icon: "person-outline", iconActive: "person" },
};

export default function TabsLayout() {
  const { session, loading } = useAuth();
  const { colors } = useTheme();
  useAutoSync();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primaryText} />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: "fade",
        // Default fade is 150 ms linear; shorter + ease-out feels snappier.
        transitionSpec: { animation: "timing", config: { duration: 100, easing: Easing.out(Easing.quad) } },
      }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: "Sell" }} />
      <Tabs.Screen name="queue" options={{ title: "Order Queue" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}

const ITEM_W = 76;
const ITEM_H = 52;
const PAD = 6;

/** White pill floating on the page that hugs its items: icon over label on
 * every tab, and a navy pill that slides to the active one. */
function FloatingTabBar({ state, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const routes = state.routes.filter((r) => TABS[r.name]);
  const activeIndex = Math.max(0, routes.findIndex((r) => r.key === state.routes[state.index]?.key));
  const slide = useRef(new Animated.Value(activeIndex)).current;
  const fades = useRef(routes.map((_, i) => new Animated.Value(i === activeIndex ? 1 : 0))).current;
  const target = useRef(activeIndex);

  // Started straight from the tap (native driver), so the pill moves before
  // the new screen has rendered instead of waiting for navigation state.
  const animateTo = useCallback(
    (i: number) => {
      if (target.current === i) return;
      target.current = i;
      Animated.parallel([
        Animated.timing(slide, { toValue: i, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ...fades.map((f, j) => Animated.timing(f, { toValue: j === i ? 1 : 0, duration: 120, useNativeDriver: true })),
      ]).start();
    },
    [slide, fades],
  );

  // Back button or any other navigation that isn't a tap on the bar.
  useEffect(() => animateTo(activeIndex), [activeIndex, animateTo]);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
      <View style={[styles.bar, getShadow(scheme).floating]}>
        <Animated.View
          pointerEvents="none"
          style={[styles.indicator, { transform: [{ translateX: Animated.multiply(slide, ITEM_W) }] }]}
        />
        {routes.map((route, i) => {
          const tab = TABS[route.name];
          const focused = i === activeIndex;
          const onPress = () => {
            const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              animateTo(i);
              navigation.navigate(route.name, route.params);
            }
          };
          return <TabItem key={route.key} tab={tab} focused={focused} fade={fades[i]} onPress={onPress} />;
        })}
      </View>
    </View>
  );
}

/** Muted outline icon and the white filled one stacked; focus crossfades them. */
function TabItem({
  tab,
  focused,
  fade,
  onPress,
}: {
  tab: (typeof TABS)[string];
  focused: boolean;
  fade: Animated.Value;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={tab.label}
      style={styles.item}
    >
      <Animated.View style={[styles.layer, { opacity: Animated.subtract(1, fade) }]}>
        <Ionicons name={tab.icon} size={22} color={colors.textMuted} />
        <Text style={[styles.label, { color: colors.textMuted }]}>{tab.label}</Text>
      </Animated.View>
      <Animated.View style={[styles.layer, StyleSheet.absoluteFill, { opacity: fade }]}>
        <Ionicons name={tab.iconActive} size={22} color={colors.onInk} />
        <Text style={[styles.label, { color: colors.onInk }]}>{tab.label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    wrap: { backgroundColor: colors.background, alignItems: "center", paddingTop: 8 },
    bar: {
      flexDirection: "row",
      padding: PAD,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    indicator: {
      position: "absolute",
      top: PAD,
      left: PAD,
      width: ITEM_W,
      height: ITEM_H,
      borderRadius: ITEM_H / 2,
      backgroundColor: colors.ink,
    },
    item: { width: ITEM_W, height: ITEM_H },
    layer: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2 },
    label: { fontFamily: fonts.semibold, fontSize: 11 },
  });
}
