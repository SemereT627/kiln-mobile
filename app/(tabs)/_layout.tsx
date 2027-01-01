import { useMemo, type ComponentProps } from "react";
import { View, ActivityIndicator, Easing, Pressable, Text, StyleSheet } from "react-native";
import { Redirect, Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/auth-context";
import { useAutoSync } from "@/hooks/use-auto-sync";
import { useTheme } from "@/context/theme-context";
import { fonts, type ThemeColors } from "@/constants/theme";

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
  const { user, loading } = useAuth();
  const { colors } = useTheme();
  useAutoSync();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primaryText} />
      </View>
    );
  }

  if (!user) {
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
      tabBar={(props) => <TabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: "Sell" }} />
      <Tabs.Screen name="queue" options={{ title: "Order Queue" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}

/** Flat bar along the bottom: icon over label, the active tab in full colour. */
function TabBar({ state, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const activeKey = state.routes[state.index]?.key;

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {state.routes
        .filter((route) => TABS[route.name])
        .map((route) => {
          const tab = TABS[route.name];
          const focused = route.key === activeKey;
          const color = focused ? colors.text : colors.textFaint;
          const onPress = () => {
            const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={tab.label}
              style={styles.item}
            >
              <Ionicons name={focused ? tab.iconActive : tab.icon} size={22} color={color} />
              <Text style={[styles.label, { color }]}>{tab.label}</Text>
            </Pressable>
          );
        })}
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    bar: {
      flexDirection: "row",
      paddingTop: 6,
      paddingHorizontal: 12,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    item: { flex: 1, height: 48, alignItems: "center", justifyContent: "center", gap: 3 },
    label: { fontFamily: fonts.semibold, fontSize: 11.5 },
  });
}
