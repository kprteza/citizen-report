// @ts-nocheck — Metro resolves react-native from the Expo app. This file lives
// outside that app, so the app's tsc cannot see react-native from here.
import { StyleSheet, Text, View } from "react-native";

/** Fixed scale. Not derived from the current data, zoom, or time range. */
export const HEAT_LEGEND_STOPS = [
  { label: "0", color: "#e2e8f0", empty: true },
  { label: "1–10", color: "#3b82f6", empty: false },
  { label: "11–100", color: "#06b6d4", empty: false },
  { label: "101–1k", color: "#f59e0b", empty: false },
  { label: "1k–10k", color: "#ef4444", empty: false },
  { label: "10k+", color: "#991b1b", empty: false },
] as const;

export function HeatLegend({
  textColor,
  backgroundColor,
  borderColor,
}: {
  textColor: string;
  backgroundColor: string;
  borderColor: string;
}) {
  return (
    <View pointerEvents="none" style={styles.row}>
      {HEAT_LEGEND_STOPS.map((stop) => (
        <View
          key={stop.label}
          style={[styles.item, { backgroundColor, borderColor }]}
        >
          <View
            style={[
              styles.swatch,
              stop.empty
                ? { backgroundColor: "transparent", borderWidth: 1, borderColor: "#94a3b8" }
                : { backgroundColor: stop.color },
            ]}
          />
          <Text style={[styles.text, { color: textColor }]}>{stop.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "nowrap", gap: 6 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderWidth: 1,
  },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  text: { fontSize: 10, fontWeight: "700" },
});
