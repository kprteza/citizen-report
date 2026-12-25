import type { ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "../theme";
import { IssueTypesProvider } from "../domain/IssueTypesProvider";
import "../i18n";
import { AppErrorBoundary } from "../errors/AppErrorBoundary";
import { LocaleProvider } from "../i18n/LocaleProvider";
import { LocationProvider } from "../location/LocationProvider";
import { SupportProvider } from "../support/SupportProvider";
import { prefetchDefaultNationwideHeat } from "../domain/heatCountStore";

prefetchDefaultNationwideHeat();

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LocaleProvider>
          <IssueTypesProvider>
            <AppErrorBoundary>
              <LocationProvider>
                <SupportProvider>{children}</SupportProvider>
              </LocationProvider>
            </AppErrorBoundary>
          </IssueTypesProvider>
        </LocaleProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}