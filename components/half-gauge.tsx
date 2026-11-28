import { Text, View } from "react-native";
import { useTheme } from "@/context/theme-context";
import { fonts } from "@/constants/theme";

const SIZE = 216;
const STROKE = 28;

/**
 * Half-ring gauge like the web's stock-health card, drawn with plain Views
 * (no react-native-svg in this app, and adding it would need a new APK).
 * Each layer is a ring whose bottom+left borders form a half circle; rotating
 * it by θ shows θ degrees of arc in the clipped top half. Layers are stacked
 * from the full span down, so each segment paints over the one after it.
 */
export function HalfGauge({
  segments,
  total,
  label,
}: {
  segments: { value: number; color: string }[];
  total: number;
  label: string;
}) {
  const { colors } = useTheme();
  const sum = segments.reduce((s, x) => s + x.value, 0);
  let acc = sum;
  const layers =
    sum > 0
      ? [...segments]
          .reverse()
          .map((s) => {
            const deg = (acc / sum) * 180;
            acc -= s.value;
            return { color: s.color, deg };
          })
      : [{ color: colors.surfaceMuted, deg: 180 }];

  return (
    <View
      accessible
      accessibilityLabel={`${total} ${label}`}
      style={{ width: SIZE, height: SIZE / 2, alignSelf: "center" }}
    >
      <View style={{ width: SIZE, height: SIZE / 2, overflow: "hidden" }}>
        {layers.map((l, i) => (
          <View
            key={i}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: SIZE,
              height: SIZE,
              borderRadius: SIZE / 2,
              borderWidth: STROKE,
              borderTopColor: "transparent",
              borderRightColor: "transparent",
              borderBottomColor: l.color,
              borderLeftColor: l.color,
              transform: [{ rotate: `${l.deg - 45}deg` }],
            }}
          />
        ))}
      </View>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" }}>
        <Text style={{ fontFamily: fonts.monoSemibold, fontSize: 26, color: colors.text, lineHeight: 30 }}>
          {total.toLocaleString("en-US")}
        </Text>
        <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.text }}>{label}</Text>
      </View>
    </View>
  );
}
