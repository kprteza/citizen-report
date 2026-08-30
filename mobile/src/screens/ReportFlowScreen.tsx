import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { IssueTypeList } from "../components/IssueTypeList";
import { clientConfig } from "../config";
import { issueTypeDef, type IssueType } from "../domain/issueTypes";
import { useDeviceId } from "../hooks/useDeviceId";
import { useLocation } from "../hooks/useLocation";
import { usePhoto } from "../hooks/usePhoto";
import { isLocalDuplicate } from "../dedupe/localDedupe";
import { historyToRecentSubmissions } from "../history/dedupeHistory";
import { historyStore } from "../history/historyStore";
import { makePhotoThumb } from "../photos/thumbnail";
import { NetworkError, submitReportOrThrow, toQueuedReport } from "../queue/flushQueue";
import { reportError } from "../errors/reportError";
import { reportQueueStore } from "../queue/reportQueueStore";
import { theme } from "../theme";
import type { HistoryEntry } from "../history/types";

type Banner = { tone: "success" | "info" | "error"; text: string } | null;

interface Props {
  onSubmitted: (entry: HistoryEntry) => Promise<void>;
  onUpdateEntry: (id: string, patch: Partial<HistoryEntry>) => Promise<void>;
}

function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ReportFlowScreen({ onSubmitted, onUpdateEntry }: Props) {
  const { t } = useTranslation();
  const deviceId = useDeviceId();
  const { permission, coordinate, error: locError, refresh } = useLocation();
  const { photo, takePhoto, clear } = usePhoto();

  const [selected, setSelected] = useState<IssueType | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const locationReady = permission === "granted" && !!coordinate;
  const canSubmit = !!deviceId && locationReady && !!selected && !submitting;

  const goBackToTypes = useCallback(() => {
    setSelected(null);
    setNote("");
    clear();
    setConfirmOpen(false);
  }, [clear]);

  useEffect(() => {
    if (!selected) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (confirmOpen) {
        setConfirmOpen(false);
        return true;
      }
      goBackToTypes();
      return true;
    });
    return () => sub.remove();
  }, [selected, confirmOpen, goBackToTypes]);

  const performSubmit = useCallback(async () => {
    if (!deviceId || !coordinate || !selected) return;
    setBanner(null);
    setConfirmOpen(false);
    const observedAt = new Date().toISOString();
    const historyId = randomId();
    const issueType = selected;
    const latitude = coordinate.latitude;
    const longitude = coordinate.longitude;
    const noteText = note.trim() || undefined;
    const photoThumb = photo ? await makePhotoThumb(photo.uri) : undefined;
    const storedHistory = await historyStore.all();

    if (
      isLocalDuplicate(
        { issueType, location: coordinate },
        historyToRecentSubmissions(storedHistory),
        Date.now(),
      )
    ) {
      await onSubmitted({
        id: historyId,
        issueType,
        latitude,
        longitude,
        note: noteText,
        hasPhoto: !!photo,
        photoThumb,
        observedAt,
        createdAt: observedAt,
        status: "duplicate_discarded",
        correlated: false,
      });
      setBanner({ tone: "info", text: t("report.duplicateRecent") });
      goBackToTypes();
      return;
    }

    const pendingEntry: HistoryEntry = {
      id: historyId,
      issueType,
      latitude,
      longitude,
      note: noteText,
      hasPhoto: !!photo,
      photoThumb,
      observedAt,
      createdAt: observedAt,
      status: "pending_sync",
      correlated: false,
    };

    setSubmitting(true);
    const payload = {
      issueType,
      latitude,
      longitude,
      note: noteText,
      observedAt,
      photoBase64: photo?.base64,
      photoContentType: photo?.contentType,
    };

    try {
      await onSubmitted(pendingEntry);
      const result = await submitReportOrThrow(clientConfig(deviceId), payload);

      if (result.status === "accepted" || result.status === "duplicate_discarded") {
        await onUpdateEntry(historyId, {
          status: result.status,
          correlated: !!result.correlation?.correlated,
          postUrl: result.correlation?.postUrl,
        });
        if (result.status === "duplicate_discarded") {
          setBanner({ tone: "info", text: t("report.duplicateRecent") });
        } else if (result.correlation?.correlated) {
          setBanner({ tone: "success", text: t("report.sentCorrelated") });
        } else {
          setBanner({ tone: "success", text: t("report.sentThanks") });
        }
        goBackToTypes();
      } else if (result.status === "unauthorized") {
        await onUpdateEntry(historyId, { status: "sync_failed" });
        setBanner({ tone: "error", text: t("report.authFailed") });
      } else if (result.status === "invalid") {
        await onUpdateEntry(historyId, { status: "sync_failed" });
        setBanner({ tone: "error", text: t("report.invalid") });
      } else {
        await onUpdateEntry(historyId, { status: "sync_failed" });
        setBanner({ tone: "error", text: t("report.sendFailed") });
      }
    } catch (err) {
      if (err instanceof NetworkError) {
        reportError(
          err,
          { area: "report", action: "submit", extra: { issueType, queued: true } },
          "warning",
        );
        const prior = historyToRecentSubmissions(await historyStore.all(), historyId);
        if (
          isLocalDuplicate(
            { issueType, location: { latitude, longitude } },
            prior,
            Date.now(),
          )
        ) {
          await onUpdateEntry(historyId, { status: "duplicate_discarded" });
          setBanner({ tone: "info", text: t("report.duplicateRecent") });
        } else {
          await reportQueueStore.add(
            toQueuedReport({
              id: historyId,
              historyEntryId: historyId,
              issueType,
              latitude,
              longitude,
              note: noteText,
              observedAt,
              photoBase64: photo?.base64,
              photoContentType: photo?.contentType,
            }),
          );
          setBanner({ tone: "info", text: t("report.networkError") });
        }
        goBackToTypes();
      } else {
        reportError(err, { area: "report", action: "submit", extra: { issueType } });
        await onUpdateEntry(historyId, { status: "sync_failed" });
        setBanner({ tone: "error", text: t("report.sendFailed") });
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    deviceId,
    coordinate,
    selected,
    note,
    photo,
    onSubmitted,
    onUpdateEntry,
    goBackToTypes,
    t,
  ]);

  const chipLabel = useMemo(
    () => (selected ? t(`issueTypes.${selected}`) : ""),
    [selected, t],
  );

  if (!selected) {
    return (
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("report.title")}</Text>
          <Text style={styles.subtitle}>{t("report.subtitle")}</Text>
        </View>
        <LocationStatus
          permission={permission}
          ready={locationReady}
          error={locError}
          onRetry={refresh}
        />
        {banner && <BannerView banner={banner} />}
        <View style={styles.listWrap}>
          <IssueTypeList onSelect={setSelected} />
        </View>
      </View>
    );
  }

  const def = issueTypeDef(selected);
  return (
    <View style={styles.root}>
      <View style={styles.detailHeader}>
        <Pressable
          onPress={goBackToTypes}
          accessibilityRole="button"
          accessibilityLabel={t("report.backToTypes")}
          style={styles.backBtn}
          hitSlop={12}
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <View style={[styles.chip, { backgroundColor: def.color }]}>
          <Ionicons name={def.icon as never} size={16} color="#fff" />
          <Text style={styles.chipText}>{chipLabel}</Text>
        </View>
      </View>

      <View style={styles.photoHalf}>
        {photo ? (
          <>
            <Image source={{ uri: photo.uri }} style={styles.photo} resizeMode="cover" />
            <TouchableOpacity style={styles.photoOverlayBtn} onPress={clear}>
              <Ionicons name="close" size={16} color="#fff" />
              <Text style={styles.photoOverlayText}>{t("report.removePhoto")}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.photoPlaceholder}>
            <Ionicons name="camera-outline" size={40} color={theme.colors.textMuted} />
            <Text style={styles.placeholderText}>{t("report.addPhoto")}</Text>
            <TouchableOpacity style={styles.secondaryBtn} onPress={takePhoto}>
              <Ionicons name="camera" size={16} color={theme.colors.text} />
              <Text style={styles.secondaryBtnText}>{t("report.camera")}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.textHalf}>
        <Text style={styles.sectionLabel}>{t("report.detailsLabel")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("report.detailsPlaceholder")}
          placeholderTextColor={theme.colors.textMuted}
          value={note}
          onChangeText={setNote}
          multiline
        />
        <LocationStatus
          permission={permission}
          ready={locationReady}
          error={locError}
          onRetry={refresh}
        />
        {banner && <BannerView banner={banner} />}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
        disabled={!canSubmit}
        onPress={() => setConfirmOpen(true)}
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.submitText}>{t("report.submit")}</Text>
        )}
      </TouchableOpacity>

      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setConfirmOpen(false)} />
        <View style={styles.modalCard}>
          <Ionicons name="warning" size={32} color={theme.colors.danger} />
          <Text style={styles.modalTitle}>{t("report.confirmTitle")}</Text>
          <Text style={styles.modalWarning}>{t("report.confirmWarning")}</Text>
          <Text style={styles.modalBody}>{t("report.confirmBody")}</Text>
          <TouchableOpacity style={styles.confirmBtn} onPress={performSubmit} disabled={submitting}>
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.confirmBtnText}>{t("report.confirmSubmit")}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelBtn} onPress={() => setConfirmOpen(false)}>
            <Text style={styles.cancelBtnText}>{t("report.confirmCancel")}</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

function BannerView({ banner }: { banner: NonNullable<Banner> }) {
  return (
    <View style={[styles.banner, styles[`banner_${banner.tone}`]]}>
      <Text style={styles.bannerText}>{banner.text}</Text>
    </View>
  );
}

function LocationStatus({
  permission,
  ready,
  error,
  onRetry,
}: {
  permission: string;
  ready: boolean;
  error: "failed" | null;
  onRetry: () => void;
}) {
  const { t } = useTranslation();

  if (ready) {
    return (
      <View style={[styles.locChip, styles.locOk]}>
        <Ionicons name="location" size={14} color={theme.colors.text} />
        <Text style={styles.locText}>{t("report.locationReady")}</Text>
      </View>
    );
  }
  const message =
    permission === "denied"
      ? t("report.locationDenied")
      : error === "failed"
        ? t("report.locationFailed")
        : t("report.locationLoading");
  return (
    <TouchableOpacity style={[styles.locChip, styles.locWarn]} onPress={onRetry}>
      <Ionicons name="location-outline" size={14} color={theme.colors.text} />
      <Text style={styles.locText}>
        {message} {t("report.locationRetry")}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.bg },
  header: { paddingHorizontal: theme.spacing(2.5), paddingTop: theme.spacing(2) },
  title: { color: theme.colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: theme.colors.textMuted, fontSize: 14, marginTop: 2, marginBottom: theme.spacing(1) },
  listWrap: { flex: 1, paddingHorizontal: theme.spacing(2.5) },
  detailHeader: {
    flexShrink: 0,
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing(1),
    paddingHorizontal: theme.spacing(2),
    paddingTop: theme.spacing(2),
    paddingBottom: theme.spacing(1),
  },
  backBtn: { padding: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  chipText: { color: "#fff", fontWeight: "700" },
  photoHalf: {
    flex: 0.9,
    margin: theme.spacing(2),
    borderRadius: theme.radius,
    overflow: "hidden",
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
  },
  photo: { width: "100%", height: "100%" },
  photoOverlayBtn: {
    position: "absolute",
    top: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  photoOverlayText: { color: "#fff", fontWeight: "600", fontSize: 12 },
  photoPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing(1) },
  placeholderText: { color: theme.colors.textMuted },
  textHalf: { flex: 0.75, paddingHorizontal: theme.spacing(2) },
  sectionLabel: { color: theme.colors.text, fontWeight: "700", marginBottom: theme.spacing(1) },
  input: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius,
    color: theme.colors.text,
    padding: theme.spacing(1.5),
    textAlignVertical: "top",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 12,
    paddingVertical: theme.spacing(1.25),
    paddingHorizontal: theme.spacing(2),
  },
  secondaryBtnText: { color: theme.colors.text, fontWeight: "600" },
  locChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    padding: theme.spacing(1.25),
    marginTop: theme.spacing(1.5),
    marginHorizontal: theme.spacing(2.5),
  },
  locOk: { backgroundColor: "#14532d" },
  locWarn: { backgroundColor: "#7c2d12" },
  locText: { color: theme.colors.text, fontSize: 13, fontWeight: "600" },
  banner: {
    borderRadius: 12,
    padding: theme.spacing(1.5),
    marginTop: theme.spacing(1.5),
    marginHorizontal: theme.spacing(2.5),
  },
  banner_success: { backgroundColor: "#14532d" },
  banner_info: { backgroundColor: "#1e3a8a" },
  banner_error: { backgroundColor: "#7f1d1d" },
  bannerText: { color: theme.colors.text, fontWeight: "600" },
  submitBtn: {
    backgroundColor: theme.colors.danger,
    paddingVertical: theme.spacing(2),
    alignItems: "center",
  },
  submitBtnDisabled: { backgroundColor: theme.colors.surfaceAlt },
  submitText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  modalCard: {
    position: "absolute",
    left: theme.spacing(2),
    right: theme.spacing(2),
    top: "28%",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius,
    padding: theme.spacing(2.5),
    alignItems: "center",
    gap: theme.spacing(1),
  },
  modalTitle: { color: theme.colors.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  modalWarning: { color: theme.colors.danger, fontSize: 16, fontWeight: "800", textAlign: "center" },
  modalBody: { color: theme.colors.textMuted, textAlign: "center", lineHeight: 20 },
  confirmBtn: {
    width: "100%",
    backgroundColor: theme.colors.danger,
    borderRadius: 12,
    paddingVertical: theme.spacing(1.5),
    alignItems: "center",
    marginTop: theme.spacing(1),
  },
  confirmBtnText: { color: "#fff", fontWeight: "800" },
  cancelBtn: { paddingVertical: theme.spacing(1) },
  cancelBtnText: { color: theme.colors.textMuted, fontWeight: "700" },
});
