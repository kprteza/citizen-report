import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useIssueTypes } from "../domain/IssueTypesProvider";
import { issueTypeLabel, type IssueType } from "../domain/issueTypes";
import { useLocale } from "../i18n/LocaleProvider";
import { useTheme } from "../theme";

export type LayerValue = IssueType | "all";

interface Props {
  visible: boolean;
  current: LayerValue;
  onSelect: (value: LayerValue) => void;
  onClose: () => void;
}

/** Bottom sheet that expands from the bottom to pick the map's report-type layer. */
export function LayerSelector({ visible, current, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { defs } = useIssueTypes();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>{t("dashboard.selectLayer")}</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel={t("common.close")}>
            <Ionicons name="close" size={22} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
        <ScrollView>
          <LayerRow
            styles={styles}
            theme={theme}
            value="all"
            label={t("dashboard.allTypes")}
            icon="layers"
            color={theme.colors.primary}
            active={current === "all"}
            onSelect={onSelect}
            onClose={onClose}
          />
          {defs.map((d) => (
            <LayerRow
              key={d.value}
              styles={styles}
              theme={theme}
              value={d.value}
              label={issueTypeLabel(d, locale)}
              icon={d.icon}
              color={d.color}
              active={current === d.value}
              onSelect={onSelect}
              onClose={onClose}
            />
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

function LayerRow({
  styles,
  theme,
  value,
  label,
  icon,
  color,
  active,
  onSelect,
  onClose,
}: {
  styles: ReturnType<typeof createStyles>;
  theme: { colors: { primary: string } };
  value: LayerValue;
  label: string;
  icon: string;
  color: string;
  active: boolean;
  onSelect: (value: LayerValue) => void;
  onClose: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.row}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => {
        onSelect(value);
        onClose();
      }}
    >
      <View style={[styles.dot, { backgroundColor: color }]}>
        <Ionicons name={icon as never} size={16} color="#fff" />
      </View>
      <Text style={[styles.rowLabel, active && styles.rowLabelActive]}>{label}</Text>
      {active && <Ionicons name="checkmark" size={20} color={theme.colors.primary} />}
    </TouchableOpacity>
  );
}

function createStyles(theme: { colors: Record<string, string>; spacing: (n: number) => number }) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
    sheet: {
      backgroundColor: theme.colors.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingBottom: theme.spacing(3),
      maxHeight: "70%",
    },
    sheetHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: theme.spacing(2),
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
    },
    sheetTitle: { color: theme.colors.text, fontSize: 18, fontWeight: "800" },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing(1.5),
      paddingVertical: theme.spacing(1.5),
      paddingHorizontal: theme.spacing(2),
    },
    dot: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    rowLabel: { flex: 1, color: theme.colors.text, fontSize: 16, fontWeight: "600" },
    rowLabelActive: { color: theme.colors.primary, fontWeight: "800" },
  });
}
