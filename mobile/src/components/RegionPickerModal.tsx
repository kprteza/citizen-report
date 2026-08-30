import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { JAPAN_PREFECTURES, type Prefecture } from "../regions/catalog";
import {
  formatCityRegionName,
  type City,
} from "../regions/cities";
import { getMacroRegion, MACRO_REGIONS } from "../regions/macroRegions";
import {
  cityGroupsForPrefecture,
  hasPrefectureSubregions,
} from "../regions/prefectureSubregions";
import type { SavedRegion } from "../regions/types";
import { theme } from "../theme";

type PickerStep = "macro" | "prefecture" | "city";

interface Props {
  visible: boolean;
  locale: string;
  onClose: () => void;
  onSelectCity: (region: SavedRegion) => void;
}

function sortCities(cities: City[], locale: string): City[] {
  return [...cities].sort((a, b) =>
    locale === "ja" ? a.nameJa.localeCompare(b.nameJa, "ja") : a.name.localeCompare(b.name),
  );
}

export function RegionPickerModal({ visible, locale, onClose, onSelectCity }: Props) {
  const { t } = useTranslation();
  const [step, setStep] = useState<PickerStep>("macro");
  const [macroCode, setMacroCode] = useState<string | null>(null);
  const [prefectureCode, setPrefectureCode] = useState<string | null>(null);

  const reset = () => {
    setStep("macro");
    setMacroCode(null);
    setPrefectureCode(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const macro = macroCode ? getMacroRegion(macroCode) : undefined;
  const prefectures: Prefecture[] = macro
    ? JAPAN_PREFECTURES.filter((p) => macro.prefectureCodes.includes(p.code))
    : [];
  const cityGroups = prefectureCode ? cityGroupsForPrefecture(prefectureCode) : [];
  const showCitySections = prefectureCode ? hasPrefectureSubregions(prefectureCode) : false;

  const prefectureLabel = (p: Prefecture) => (locale === "ja" ? p.nameJa : p.name);

  const title =
    step === "macro"
      ? t("settings.selectMacroRegion")
      : step === "prefecture"
        ? t("settings.selectPrefecture")
        : t("settings.selectCity");

  const goBack = () => {
    if (step === "city") {
      setStep("prefecture");
      setPrefectureCode(null);
      return;
    }
    if (step === "prefecture") {
      setStep("macro");
      setMacroCode(null);
    }
  };

  const selectPrefecture = (code: string) => {
    setPrefectureCode(code);
    setStep("city");
  };

  const selectCity = (c: City) => {
    onSelectCity({
      id: `city-${c.code}`,
      name: formatCityRegionName(c, locale),
      latitude: c.latitude,
      longitude: c.longitude,
      source: "manual",
      prefectureCode: c.prefectureCode,
      cityCode: c.code,
    });
    handleClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} />
      <View style={styles.sheet}>
        <View style={styles.sheetHead}>
          {step !== "macro" ? (
            <TouchableOpacity onPress={goBack} style={styles.backBtn} accessibilityLabel={t("common.back")}>
              <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
            </TouchableOpacity>
          ) : (
            <View style={styles.backBtn} />
          )}
          <Text style={styles.sheetTitle}>{title}</Text>
          <TouchableOpacity onPress={handleClose} accessibilityLabel={t("common.close")}>
            <Ionicons name="close" size={22} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
        <ScrollView>
          {step === "macro" &&
            MACRO_REGIONS.map((m) => (
              <TouchableOpacity
                key={m.code}
                style={styles.pickRow}
                onPress={() => {
                  setMacroCode(m.code);
                  setStep("prefecture");
                }}
              >
                <Text style={styles.pickName}>{t(`settings.macroRegions.${m.code}`)}</Text>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            ))}
          {step === "prefecture" &&
            prefectures.map((p) => (
              <TouchableOpacity
                key={p.code}
                style={styles.pickRow}
                onPress={() => selectPrefecture(p.code)}
              >
                <Text style={styles.pickName}>{prefectureLabel(p)}</Text>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            ))}
          {step === "city" &&
            (showCitySections
              ? cityGroups.map((group) => (
                  <View key={group.subregionCode}>
                    <Text style={styles.sectionHeader}>
                      {t(`settings.subregions.${group.subregionCode}`)}
                    </Text>
                    {sortCities(group.cities, locale).map((c) => (
                      <TouchableOpacity
                        key={c.code}
                        style={styles.pickRow}
                        onPress={() => selectCity(c)}
                      >
                        <Text style={styles.pickName}>{locale === "ja" ? c.nameJa : c.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ))
              : sortCities(cityGroups[0]?.cities ?? [], locale).map((c) => (
                  <TouchableOpacity key={c.code} style={styles.pickRow} onPress={() => selectCity(c)}>
                    <Text style={styles.pickName}>{locale === "ja" ? c.nameJa : c.name}</Text>
                  </TouchableOpacity>
                )))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "75%",
    paddingBottom: theme.spacing(3),
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: theme.spacing(2),
    borderBottomColor: theme.colors.border,
    borderBottomWidth: 1,
  },
  backBtn: { width: 28 },
  sheetTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: "800",
    flex: 1,
    textAlign: "center",
  },
  pickRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: theme.spacing(1.5),
    paddingHorizontal: theme.spacing(2),
    borderBottomColor: theme.colors.border,
    borderBottomWidth: 1,
  },
  pickName: { color: theme.colors.text, fontSize: 16, fontWeight: "600" },
  sectionHeader: {
    color: theme.colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    paddingTop: theme.spacing(2),
    paddingBottom: theme.spacing(0.75),
    paddingHorizontal: theme.spacing(2),
    backgroundColor: theme.colors.bg,
  },
});
