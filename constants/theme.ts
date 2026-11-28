export type ThemeColors = typeof lightColors;

// MoonRow tokens, same as kiln-web's app/globals.css (oklch converted to hex):
// grey page, white borderless cards, navy "ink" for chips and the active tab,
// terracotta primary for the main action only.
export const lightColors = {
  /** Button and chip fills (white text on top). */
  primary: "#b35025",
  /** Primary used as text or an icon on a card or the page. */
  primaryText: "#b35025",
  primarySoft: "#ffe1d2",
  onPrimarySoft: "#8a3712",
  ink: "#16213a",
  onInk: "#ffffff",
  /** Secondary text on an ink surface (cart bar). */
  onInkMuted: "#cbd1df",
  /** "Synced" dot. */
  live: "#009b58",
  success: "#00794a",
  successSoft: "#e6f6ee",
  warning: "#8a5300",
  warningSoft: "#fff3dc",
  danger: "#b40009",
  dangerSoft: "#fde8e8",
  text: "#16181d",
  textMuted: "#5b5b5b",
  textFaint: "#8f8f8f",
  border: "#e5e5e5",
  surface: "#ffffff",
  surfaceMuted: "#f5f5f5",
  background: "#f1f2f4",
  scrim: "rgba(22,33,58,0.45)",
  chartApproved: "#b35025",
  chartRejected: "#a5a5a5",
};

export const darkColors: ThemeColors = {
  primary: "#bd5429",
  primaryText: "#ef8a60",
  primarySoft: "#481803",
  onPrimarySoft: "#f39f7f",
  ink: "#cbd1df",
  onInk: "#141922",
  onInkMuted: "#3a4152",
  live: "#00b66d",
  success: "#3fd18f",
  successSoft: "rgba(0,182,109,0.16)",
  warning: "#ffbe4d",
  warningSoft: "rgba(255,167,20,0.16)",
  danger: "#ff8a8c",
  dangerSoft: "rgba(255,100,103,0.16)",
  text: "#fafafa",
  textMuted: "#ababab",
  textFaint: "#7a7876",
  border: "rgba(255,255,255,0.08)",
  surface: "#191715",
  surfaceMuted: "#272523",
  background: "#0e0c0b",
  scrim: "rgba(0,0,0,0.6)",
  chartApproved: "#df784e",
  chartRejected: "#6b6967",
};

// Inter for text, Geist Mono for prices and quantities — same as kiln-web.
// Each weight is its own family: never pair these with fontWeight.
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  mono: "GeistMono_500Medium",
  monoSemibold: "GeistMono_600SemiBold",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  card: 20,
  sheet: 28,
  pill: 999,
};

export function getShadow(scheme: "light" | "dark") {
  return {
    floating:
      scheme === "dark"
        ? {
            shadowColor: "#000000",
            shadowOpacity: 0.5,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 10,
          }
        : {
            shadowColor: "#16213a",
            shadowOpacity: 0.12,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 8,
          },
  };
}
