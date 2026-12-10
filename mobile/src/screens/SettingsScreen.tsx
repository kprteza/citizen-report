import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useTranslation } from "react-i18next";
import { AdBanner } from "../components/AdBanner";
import { RegionPickerModal } from "../components/RegionPickerModal";
import { useLocale } from "../i18n/LocaleProvider";
import { MAX_REGIONS, type SavedRegion } from "../regions/types";
import { formatGpsRegionName } from "../regions/geocode";
import { savedRegionLabel } from "../regions/cities";
import { useSupportTier } from "../support/SupportProvider";
import { useTheme } from "../theme";
import { appVersion } from "../utils/appVersion";
import { clearLocalData } from "../storage/clearLocalData";
import { enqueueContact, flushContactQueue } from "../queue/flushContactQueue";
import { clientConfig, enableExternalDonations } from "../config";
import { useDeviceId } from "../hooks/useDeviceId";

interface Props {
  regions: SavedRegion[];
  canAddRegion: boolean;
  onAddRegion: (region: SavedRegion) => void;
  onRemoveRegion: (id: string) => void;
  onHistoryCleared?: () => void;
}

export function SettingsScreen({
  regions,
  canAddRegion,
  onAddRegion,
  onRemoveRegion,
  onHistoryCleared,
}: Props) {
  const { t } = useTranslation();
  const { locale, setLocale } = useLocale();
  const { theme, mode, setMode } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { tier, buyOneTime, buyMonthly, adsHidden } = useSupportTier();
  const showExternalDonations = enableExternalDonations();
  const deviceId = useDeviceId();
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactSubject, setContactSubject] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactSending, setContactSending] = useState(false);

  useEffect(() => {
    if (deviceId) void flushContactQueue(clientConfig(deviceId));
  }, [deviceId]);

  const addByGps = async () => {
    setGpsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const coordinate = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      const name = await formatGpsRegionName(coordinate, locale);
      onAddRegion({
        id: `gps-${Date.now()}`,
        name,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
        source: "gps",
      });
    } finally {
      setGpsLoading(false);
    }
  };

  const confirmClearCache = () => {
    Alert.alert(t("settings.clearCacheTitle"), t("settings.clearCacheMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.clearCacheConfirm"),
        style: "destructive",
        onPress: () => {
          void clearLocalData().then(() => onHistoryCleared?.());
        },
      },
    ]);
  };

  const sendContact = useCallback(async () => {
    if (!contactSubject.trim() || !contactMessage.trim()) return;
    setContactSending(true);
    try {
      const payload = {
        name: contactName.trim() || undefined,
        subject: contactSubject.trim(),
        message: contactMessage.trim(),
      };
      if (deviceId) {
        try {
          await flushContactQueue(clientConfig(deviceId));
          const { submitContact } = await import("../api/reportClient");
          await submitContact(clientConfig(deviceId), payload);
        } catch {
          await enqueueContact(payload);
          Alert.alert(t("settings.contactQueuedTitle"), t("settings.contactQueuedMessage"));
        }
      } else {
        await enqueueContact(payload);
      }
      setContactName("");
      setContactSubject("");
      setContactMessage("");
      setContactOpen(false);
      Alert.alert(t("settings.contactSentTitle"), t("settings.contactSentMessage"));
    } finally {
      setContactSending(false);
    }
  }, [contactMessage, contactName, contactSubject, deviceId, t]);

  const appearanceLabel = mode === "dark" ? t("settings.dark") : t("settings.light");

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t("settings.title")}</Text>

        <View style={styles.sectionHeadRow}>
          <Text style={styles.sectionHead}>
            {t("settings.savedRegions")} {regions.length} / {MAX_REGIONS}
          </Text>
          {regions.length > 0 && (
            <TouchableOpacity onPress={() => setEditing((e) => !e)}>
              <Text style={styles.editLink}>{editing ? t("settings.done") : t("settings.edit")}</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.card}>
          {regions.length === 0 ? (
            <Text style={styles.muted}>{t("settings.noRegions", { max: MAX_REGIONS })}</Text>
          ) : (
            regions.map((r) => (
              <View key={r.id} style={styles.regionRow}>
                <Ionicons
                  name={r.source === "gps" ? "navigate" : "location"}
                  size={18}
                  color={theme.colors.primary}
                />
                <Text style={styles.regionName}>{savedRegionLabel(r, locale)}</Text>
                {editing && (
                  <TouchableOpacity onPress={() => onRemoveRegion(r.id)}>
                    <Ionicons name="trash" size={18} color={theme.colors.danger} />
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
          <View style={styles.addRow}>
            <TouchableOpacity
              style={[styles.addBtn, (!canAddRegion || gpsLoading) && styles.disabled]}
              disabled={!canAddRegion || gpsLoading}
              onPress={() => void addByGps()}
            >
              {gpsLoading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="navigate" size={16} color="#fff" />
              )}
              <Text style={styles.addBtnText}>{t("settings.useGps")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.addBtn, !canAddRegion && styles.disabled]}
              disabled={!canAddRegion}
              onPress={() => setPickerOpen(true)}
            >
              <Ionicons name="list" size={16} color="#fff" />
              <Text style={styles.addBtnText}>{t("settings.byRegion")}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {showExternalDonations ? (
          <>
            <Text style={styles.sectionHead}>{t("settings.support")}</Text>
            <View style={styles.card}>
              {tier !== "none" ? (
                <Text style={styles.activeSupport}>{t("settings.supportActive")}</Text>
              ) : null}
              <SupportOption
                styles={styles}
                theme={theme}
                icon="heart"
                title={t("settings.supportOneTime")}
                subtitle={t("settings.supportOneTimeDesc")}
                onPress={() => void buyOneTime()}
              />
              <SupportOption
                styles={styles}
                theme={theme}
                icon="calendar"
                title={t("settings.supportMonthly")}
                subtitle={t("settings.supportMonthlyDesc")}
                onPress={() => void buyMonthly()}
              />
              <Text style={styles.devNote}>{t("settings.supportDevNote")}</Text>
            </View>
          </>
        ) : null}

        <Text style={styles.sectionHead}>{t("settings.appSettings")}</Text>
        <View style={styles.card}>
          <SettingRow
            styles={styles}
            theme={theme}
            icon="language"
            label={t("settings.language")}
            value={locale === "en" ? t("settings.english") : t("settings.japanese")}
            onPress={() => setLangOpen(true)}
          />
          <SettingRow
            styles={styles}
            theme={theme}
            icon="color-palette"
            label={t("settings.appearance")}
            value={appearanceLabel}
            onPress={() => setThemeOpen(true)}
          />
          <SettingRow
            styles={styles}
            theme={theme}
            icon="refresh"
            label={t("settings.clearCache")}
            onPress={confirmClearCache}
          />
        </View>

        <Text style={styles.sectionHead}>{t("settings.about")}</Text>
        <View style={styles.card}>
          <SettingRow
            styles={styles}
            theme={theme}
            icon="information-circle"
            label={t("settings.version")}
            value={appVersion()}
          />
          <SettingRow
            styles={styles}
            theme={theme}
            icon="lock-closed"
            label={t("settings.privacy")}
            onPress={() => setPrivacyOpen(true)}
          />
          <SettingRow
            styles={styles}
            theme={theme}
            icon="mail"
            label={t("settings.contact")}
            onPress={() => setContactOpen(true)}
          />
        </View>
      </ScrollView>

      <AdBanner hidden={adsHidden} />

      <RegionPickerModal
        visible={pickerOpen}
        locale={locale}
        onClose={() => setPickerOpen(false)}
        onSelectCity={onAddRegion}
      />

      <PickerSheet
        visible={langOpen}
        title={t("settings.languageTitle")}
        onClose={() => setLangOpen(false)}
        styles={styles}
        theme={theme}
      >
        {(["en", "ja"] as const).map((l) => (
          <TouchableOpacity
            key={l}
            style={styles.pickRow}
            onPress={() => {
              void setLocale(l);
              setLangOpen(false);
            }}
          >
            <Text style={styles.pickName}>{l === "en" ? t("settings.english") : t("settings.japanese")}</Text>
            {locale === l && <Ionicons name="checkmark" size={20} color={theme.colors.primary} />}
          </TouchableOpacity>
        ))}
      </PickerSheet>

      <PickerSheet
        visible={themeOpen}
        title={t("settings.appearanceTitle")}
        onClose={() => setThemeOpen(false)}
        styles={styles}
        theme={theme}
      >
        {(["dark", "light"] as const).map((m) => (
          <TouchableOpacity
            key={m}
            style={styles.pickRow}
            onPress={() => {
              setMode(m);
              setThemeOpen(false);
            }}
          >
            <Text style={styles.pickName}>{m === "dark" ? t("settings.dark") : t("settings.light")}</Text>
            {mode === m && <Ionicons name="checkmark" size={20} color={theme.colors.primary} />}
          </TouchableOpacity>
        ))}
      </PickerSheet>

      <Modal visible={privacyOpen} animationType="slide" onRequestClose={() => setPrivacyOpen(false)}>
        <View style={styles.privacyRoot}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{t("settings.privacy")}</Text>
            <TouchableOpacity onPress={() => setPrivacyOpen(false)}>
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.privacyBody}>
            <Text style={styles.privacyText}>{t("settings.privacyBody")}</Text>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={contactOpen} animationType="slide" onRequestClose={() => setContactOpen(false)}>
        <View style={styles.privacyRoot}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{t("settings.contact")}</Text>
            <TouchableOpacity onPress={() => setContactOpen(false)}>
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.contactForm} keyboardShouldPersistTaps="handled">
            <Text style={styles.fieldLabel}>{t("settings.contactName")}</Text>
            <TextInput
              style={styles.input}
              value={contactName}
              onChangeText={setContactName}
              placeholder={t("settings.contactNamePlaceholder")}
              placeholderTextColor={theme.colors.textMuted}
            />
            <Text style={styles.fieldLabel}>{t("settings.contactSubject")}</Text>
            <TextInput
              style={styles.input}
              value={contactSubject}
              onChangeText={setContactSubject}
              placeholder={t("settings.contactSubjectPlaceholder")}
              placeholderTextColor={theme.colors.textMuted}
            />
            <Text style={styles.fieldLabel}>{t("settings.contactMessage")}</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={contactMessage}
              onChangeText={setContactMessage}
              multiline
              placeholder={t("settings.contactMessagePlaceholder")}
              placeholderTextColor={theme.colors.textMuted}
            />
            <TouchableOpacity
              style={[styles.submitBtn, contactSending && styles.disabled]}
              disabled={contactSending}
              onPress={() => void sendContact()}
            >
              {contactSending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>{t("settings.contactSend")}</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function PickerSheet({
  visible,
  title,
  onClose,
  children,
  styles,
  theme,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  styles: ReturnType<typeof createStyles>;
  theme: { colors: { text: string } };
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={22} color={theme.colors.text} />
          </TouchableOpacity>
        </View>
        {children}
      </View>
    </Modal>
  );
}

function SupportOption({
  styles,
  theme,
  icon,
  title,
  subtitle,
  onPress,
}: {
  styles: ReturnType<typeof createStyles>;
  theme: { colors: { textMuted: string } };
  icon: string;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.supportRow} onPress={onPress}>
      <View style={styles.heart}>
        <Ionicons name={icon as never} size={20} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{title}</Text>
        <Text style={styles.muted}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
    </TouchableOpacity>
  );
}

function SettingRow({
  styles,
  theme,
  icon,
  label,
  value,
  onPress,
}: {
  styles: ReturnType<typeof createStyles>;
  theme: { colors: { textMuted: string } };
  icon: string;
  label: string;
  value?: string;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity style={styles.settingRow} disabled={!onPress} onPress={onPress}>
      <Ionicons name={icon as never} size={18} color={theme.colors.textMuted} />
      <Text style={styles.rowLabel}>{label}</Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} /> : null}
    </TouchableOpacity>
  );
}

function createStyles(theme: { colors: Record<string, string>; radius: number; spacing: (n: number) => number }) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.colors.bg },
    content: { padding: theme.spacing(2), paddingBottom: theme.spacing(2) },
    title: { color: theme.colors.text, fontSize: 28, fontWeight: "800", marginBottom: theme.spacing(1) },
    sectionHeadRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: theme.spacing(2),
    },
    sectionHead: {
      color: theme.colors.textMuted,
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
      marginTop: theme.spacing(2),
      marginBottom: theme.spacing(1),
    },
    editLink: { color: theme.colors.primary, fontWeight: "700" },
    card: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius,
      padding: theme.spacing(1.5),
    },
    muted: { color: theme.colors.textMuted },
    regionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing(1.25),
      paddingVertical: theme.spacing(1),
    },
    regionName: { color: theme.colors.text, fontWeight: "600", flex: 1 },
    addRow: { flexDirection: "row", gap: theme.spacing(1.25), marginTop: theme.spacing(1) },
    addBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: theme.spacing(1),
      paddingHorizontal: theme.spacing(1.75),
    },
    addBtnText: { color: "#fff", fontWeight: "700" },
    disabled: { opacity: 0.4 },
    supportRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing(1.5),
      paddingVertical: theme.spacing(1),
    },
    heart: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.colors.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    activeSupport: { color: theme.colors.success, fontWeight: "700", marginBottom: theme.spacing(1) },
    devNote: { color: theme.colors.textMuted, fontSize: 11, marginTop: theme.spacing(1), fontStyle: "italic" },
    settingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing(1.25),
      paddingVertical: theme.spacing(1.25),
    },
    rowLabel: { color: theme.colors.text, fontWeight: "600", flex: 1 },
    rowValue: { color: theme.colors.textMuted, fontWeight: "600" },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
    sheet: {
      backgroundColor: theme.colors.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      maxHeight: "70%",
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
    sheetTitle: { color: theme.colors.text, fontSize: 18, fontWeight: "800" },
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
    privacyRoot: { flex: 1, backgroundColor: theme.colors.bg },
    privacyBody: { padding: theme.spacing(2) },
    privacyText: { color: theme.colors.text, fontSize: 15, lineHeight: 22 },
    contactForm: { padding: theme.spacing(2), gap: theme.spacing(1) },
    fieldLabel: { color: theme.colors.textMuted, fontWeight: "700", marginTop: theme.spacing(1) },
    input: {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: theme.spacing(1.25),
      color: theme.colors.text,
    },
    textArea: { minHeight: 120, textAlignVertical: "top" },
    submitBtn: {
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      padding: theme.spacing(1.5),
      alignItems: "center",
      marginTop: theme.spacing(2),
    },
    submitBtnText: { color: "#fff", fontWeight: "800" },
  });
}
