import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useTheme } from "../theme";
import { TabBar } from "../components/TabBar";
import type { TabKey } from "../navigation/tabs";
import { ReportFlowScreen } from "../screens/ReportFlowScreen";
import { HistoryScreen } from "../screens/HistoryScreen";
import { DashboardScreen } from "../screens/DashboardScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { useHistory } from "../hooks/useHistory";
import { useRegions } from "../hooks/useRegions";
import { useDeviceId } from "../hooks/useDeviceId";
import { useReportQueue } from "../hooks/useReportQueue";
import { useSupportTier } from "../support/SupportProvider";
import { useAppUpdates } from "../updates/useAppUpdates";

export function MobileShell() {
  useAppUpdates();
  const [tab, setTab] = useState<TabKey>("report");
  const { entries, add, update, reload } = useHistory();
  const { theme, mode } = useTheme();
  const { regions, canAdd, add: addRegion, remove: removeRegion } = useRegions();
  const deviceId = useDeviceId();
  const { adsHidden } = useSupportTier();

  const onSynced = useCallback(
    (synced: { historyEntryId: string; status: "accepted" | "duplicate_discarded"; correlated: boolean; postUrl?: string }[]) => {
      for (const s of synced) {
        void update(s.historyEntryId, {
          status: s.status,
          correlated: s.correlated,
          postUrl: s.postUrl,
        });
      }
    },
    [update],
  );

  const onFailed = useCallback(
    (failed: { historyEntryId: string }[]) => {
      for (const f of failed) {
        void update(f.historyEntryId, { status: "sync_failed" });
      }
    },
    [update],
  );

  const queueHandlers = useMemo(
    () => ({ onSynced, onFailed }),
    [onSynced, onFailed],
  );

  useReportQueue(deviceId, queueHandlers);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={["top"]}>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <View style={styles.screen}>
        {tab === "report" && (
          <ReportFlowScreen onSubmitted={add} onUpdateEntry={update} />
        )}
        {tab === "history" && <HistoryScreen entries={entries} adsHidden={adsHidden} />}
        {tab === "dashboard" && (
          <DashboardScreen deviceId={deviceId} regions={regions} adsHidden={adsHidden} />
        )}
        {tab === "settings" && (
          <SettingsScreen
            regions={regions}
            canAddRegion={canAdd}
            onAddRegion={addRegion}
            onRemoveRegion={removeRegion}
            onHistoryCleared={reload}
          />
        )}
      </View>
      <TabBar active={tab} onChange={setTab} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  screen: { flex: 1 },
});