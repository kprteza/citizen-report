import { useMemo, useRef } from "react";
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../theme/ThemeProvider";

interface Props {
  title: string;
  when: string;
  note?: string | null;
  coordinateLabel: string;
  color: string;
  icon: string;
  closeLabel: string;
  onClose: () => void;
}

/** Phone-sized report detail. Drag the handle down to dismiss. */
export function ReportDetailSheet({
  title,
  when,
  note,
  coordinateLabel,
  color,
  icon,
  closeLabel,
  onClose,
}: Props) {
  const { theme, mode } = useTheme();
  const styles = useMemo(() => createStyles(theme, mode), [theme, mode]);
  const translateY = useRef(new Animated.Value(0)).current;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) =>
        gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderMove: (_evt, gesture) => {
        translateY.setValue(Math.max(0, gesture.dy));
      },
      onPanResponderRelease: (_evt, gesture) => {
        if (gesture.dy > 72 || gesture.vy > 0.8) {
          onClose();
          translateY.setValue(0);
          return;
        }
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 0,
        }).start();
      },
    }),
  ).current;

  return (
    <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
      <View style={styles.handleHit} {...pan.panHandlers}>
        <View style={styles.handle} />
      </View>
      <View style={styles.row}>
        <View style={[styles.badge, { backgroundColor: color }]}>
          <Ionicons name={icon as never} size={22} color="#fff" />
        </View>
        <View style={styles.meta}>
          <Text style={styles.title}>{title}</Text>
          {when ? <Text style={styles.when}>{when}</Text> : null}
        </View>
        <TouchableOpacity
          onPress={onClose}
          accessibilityLabel={closeLabel}
          hitSlop={12}
          style={styles.close}
        >
          <Ionicons name="close" size={22} color={theme.colors.textMuted} />
        </TouchableOpacity>
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <Text style={styles.coord}>{coordinateLabel}</Text>
    </Animated.View>
  );
}

function createStyles(
  theme: { colors: Record<string, string> },
  mode: "dark" | "light",
) {
  const glassBg = mode === "dark" ? "rgba(15, 23, 42, 0.96)" : "rgba(255, 255, 255, 0.98)";
  const glassBorder = mode === "dark" ? "rgba(148, 163, 184, 0.28)" : "rgba(15, 23, 42, 0.12)";
  return StyleSheet.create({
    sheet: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 1300,
      backgroundColor: glassBg,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderWidth: 1,
      borderColor: glassBorder,
      paddingHorizontal: 16,
      paddingBottom: 18,
      shadowColor: "#000",
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 8,
    },
    handleHit: { alignItems: "center", paddingTop: 10, paddingBottom: 8 },
    handle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.textMuted,
      opacity: 0.7,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    badge: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    meta: { flex: 1 },
    title: { color: theme.colors.text, fontSize: 17, fontWeight: "800" },
    when: { color: theme.colors.textMuted, fontSize: 13, marginTop: 2, fontWeight: "600" },
    close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    note: {
      color: theme.colors.text,
      fontSize: 15,
      lineHeight: 21,
      marginTop: 12,
    },
    coord: {
      color: theme.colors.textMuted,
      fontSize: 13,
      fontWeight: "700",
      marginTop: 10,
    },
  });
}
