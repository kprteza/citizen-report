import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface Props {
  title: string;
  when: string;
  location: string;
  note?: string | null;
  color: string;
  icon: string;
  closeLabel: string;
  onClose: () => void;
}

/** Compact dark-glass pin card. Dismisses from the map on the next gesture. */
export function ReportDetailSheet({
  title,
  when,
  location,
  note,
  color,
  icon,
  closeLabel,
  onClose,
}: Props) {
  return (
    <View style={styles.card} testID="pin-detail-card">
      <View style={styles.row}>
        <View style={[styles.badge, { backgroundColor: color }]}>
          <Ionicons name={icon as never} size={16} color="#fff" />
        </View>
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {when ? (
            <Text style={styles.sub} numberOfLines={1}>
              {when}
            </Text>
          ) : null}
          {location ? (
            <Text style={styles.sub} numberOfLines={1}>
              {location}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={onClose}
          accessibilityLabel={closeLabel}
          hitSlop={12}
          style={styles.close}
        >
          <Ionicons name="close" size={18} color="rgba(226, 232, 240, 0.78)" />
        </TouchableOpacity>
      </View>
      {note ? (
        <Text style={styles.note} numberOfLines={4}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 16,
    maxWidth: 360,
    alignSelf: "center",
    zIndex: 1300,
    backgroundColor: "rgba(15, 23, 42, 0.9)",
    borderColor: "rgba(148, 163, 184, 0.28)",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: "#000",
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 8,
    ...(Platform.OS === "web" ? ({ backdropFilter: "blur(10px)" } as object) : null),
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  meta: { flex: 1, minWidth: 0 },
  title: { color: "#f8fafc", fontSize: 14, fontWeight: "800" },
  sub: { color: "rgba(226, 232, 240, 0.78)", fontSize: 12, marginTop: 1, fontWeight: "600" },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  note: {
    color: "#e2e8f0",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
  },
});
