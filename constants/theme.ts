export type ThemeColors = typeof lightColors;

// Same colours as kiln-web's app/globals.css: cool grey page, white cards,
// near-black main buttons, blue for links and selected things.
export const lightColors = {
  /** Main button fill; its text and icons use onPrimary. */
  primary: "#111111",
  onPrimary: "#ffffff",
  /** Links, selected things, and icons on a card or the page. */
  primaryText: "#2160dc",
  primarySoft: "#f0f4fe",
  onPrimarySoft: "#2160dc",
  ink: "#111111",
  onInk: "#ffffff",
  /** Secondary text on an ink surface (cart bar). */
  onInkMuted: "#c4c8cf",
  /** "Synced" dot. */
  live: "#05c97f",
  success: "#08794f",
  successSoft: "#eefbf6",
  warning: "#8a5300",
  warningSoft: "#fff6e2",
  danger: "#b3261e",
  dangerSoft: "#fdecec",
  text: "#16181d",
  textMuted: "#565b64",
  textFaint: "#6a6f79",
  border: "#ececef",
  surface: "#ffffff",
  surfaceMuted: "#f1f1f3",
  background: "#f6f7f9",
  scrim: "rgba(16,20,28,0.45)",
  chartApproved: "#3b7bea",
  chartRejected: "#c4c8cf",
};

export const darkColors: ThemeColors = {
  primary: "#f1f2f4",
  onPrimary: "#111111",
  primaryText: "#7ba6ff",
  primarySoft: "#1f2d4a",
  onPrimarySoft: "#a9c5ff",
  ink: "#f1f2f4",
  onInk: "#111111",
  onInkMuted: "#4c515a",
  live: "#05c97f",
  success: "#3fd18f",
  successSoft: "rgba(0,182,109,0.16)",
  warning: "#ffbe4d",
  warningSoft: "rgba(255,167,20,0.16)",
  danger: "#ff8a8c",
  dangerSoft: "rgba(255,100,103,0.16)",
  text: "#f1f2f4",
  textMuted: "#a5abb6",
  textFaint: "#8b919c",
  border: "rgba(255,255,255,0.08)",
  surface: "#1f2126",
  surfaceMuted: "#2b2e35",
  background: "#16181c",
  scrim: "rgba(0,0,0,0.6)",
  chartApproved: "#7ba6ff",
  chartRejected: "#6a6f79",
};

// Figtree everywhere, same as kiln-web.
// Each weight is its own family: never pair these with fontWeight.
export const fonts = {
  regular: "Figtree_400Regular",
  medium: "Figtree_500Medium",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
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
  card: 16,
  sheet: 24,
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
            shadowColor: "#1a1e2a",
            shadowOpacity: 0.12,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 8,
          },
  };
}
