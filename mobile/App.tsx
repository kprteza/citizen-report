import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ThemeProvider, useTheme } from "./src/theme";
import { IssueTypesProvider } from "./src/domain/IssueTypesProvider";
import "./src/i18n";
import { AppErrorBoundary } from "./src/errors/AppErrorBoundary";
import { LocaleProvider } from "./src/i18n/LocaleProvider";
import { LocationProvider } from "./src/location/LocationProvider";
import { SupportProvider, useSupportTier } from "./src/support/SupportProvider";
import { TabBar } from "./src/components/TabBar";
import type { TabKey } from "./src/navigation/tabs";
import { ReportFlowScreen } from "./src/screens/ReportFlowScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { DashboardScreen } from "./src/screens/DashboardScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { useHistory } from "./src/hooks/useHistory";
import { useRegions } from "./src/hooks/useRegions";
import { useDeviceId } from "./src/hooks/useDeviceId";
import { useReportQueue } from "./src/hooks/useReportQueue";

function AppInner() {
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

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LocaleProvider>
          <IssueTypesProvider>
            <AppErrorBoundary>
              <LocationProvider>
                <SupportProvider>
                  <AppInner />
                </SupportProvider>
              </LocationProvider>
            </AppErrorBoundary>
          </IssueTypesProvider>
        </LocaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  screen: { flex: 1 },
});
