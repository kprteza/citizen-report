import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useIssueTypes } from "../domain/IssueTypesProvider";
import { issueTypeLabel, type IssueType } from "../domain/issueTypes";
import { useLocale } from "../i18n/LocaleProvider";
import { useTheme } from "../theme";

interface Props {
  onSelect: (value: IssueType) => void;
}

/** Tap-to-continue list of report types — one tap selects and advances. */
export function IssueTypeList({ onSelect }: Props) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { defs } = useIssueTypes();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <ScrollView contentContainerStyle={styles.list}>
      {defs.map((def) => {
        const label = def.labelEn ? issueTypeLabel(def, locale) : t(`issueTypes.${def.value}`);
        return (
          <TouchableOpacity
            key={def.value}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => onSelect(def.value)}
          >
            <View style={[styles.iconWrap, { backgroundColor: def.color }]}>
              <Ionicons name={def.icon as never} size={22} color="#fff" />
            </View>
            <Text style={styles.label}>{label}</Text>
            <Ionicons name="chevron-forward" size={20} color={theme.colors.textMuted} />
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

function createStyles(theme: { colors: Record<string, string>; radius: number; spacing: (n: number) => number }) {
  return StyleSheet.create({
    list: { paddingVertical: theme.spacing(1) },
    row: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius,
      padding: theme.spacing(1.75),
      marginBottom: theme.spacing(1.25),
      gap: theme.spacing(1.5),
    },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    label: { flex: 1, color: theme.colors.text, fontSize: 16, fontWeight: "700" },
  });
}
