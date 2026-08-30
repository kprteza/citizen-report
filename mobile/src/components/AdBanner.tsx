import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { theme } from "../theme";

interface Props {
  /** Hide when user has an active supporter subscription. */
  hidden?: boolean;
}

/**
 * Banner ad slot. Expo Go shows a placeholder; production builds wire AdMob unit
 * IDs via EXPO_PUBLIC_ADMOB_BANNER_ID.
 */
export function AdBanner({ hidden }: Props) {
  const { t } = useTranslation();
  if (hidden) return null;

  const unitId = process.env.EXPO_PUBLIC_ADMOB_BANNER_ID;
  if (unitId) {
    // Native AdMob requires a dev/production build — placeholder until wired.
  }

  return (
    <View style={styles.banner} accessibilityRole="text">
      <Text style={styles.label}>{t("ads.placeholder")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: theme.colors.surfaceAlt,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingVertical: theme.spacing(1.25),
    alignItems: "center",
  },
  label: { color: theme.colors.textMuted, fontSize: 12, fontWeight: "600" },
});
