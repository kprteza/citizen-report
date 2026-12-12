import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppProviders } from "./src/providers/AppProviders";
import SiteWebChrome from "./src/components/SiteWebChrome";
import { DashboardScreen } from "./src/screens/DashboardScreen";
import { useDeviceId } from "./src/hooks/useDeviceId";
import { useRegions } from "./src/hooks/useRegions";
import { useSupportTier } from "./src/support/SupportProvider";
import { useTheme } from "./src/theme/ThemeProvider";

function SiteDashboard() {
  const { mode } = useTheme();
  const deviceId = useDeviceId();
  const { regions } = useRegions();
  const { adsHidden } = useSupportTier();
  const shell =
    Platform.OS === "web"
      ? ({
          flex: 1,
          height: "100dvh",
          maxHeight: "100dvh",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        } as unknown as ViewStyle)
      : styles.fill;

  return (
    <View style={shell}>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <SiteWebChrome />
      <View style={styles.mapArea}>
        <DashboardScreen deviceId={deviceId} regions={regions} adsHidden={adsHidden} />
      </View>
    </View>
  );
}

/** Public site only: shared header + same {@link DashboardScreen} as the mobile app tab. */
export default function SiteApp() {
  return (
    <AppProviders>
      <SiteDashboard />
    </AppProviders>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  mapArea: { flex: 1, position: "relative", overflow: "hidden" },
});
