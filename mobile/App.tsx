import { AppProviders } from "./src/providers/AppProviders";
import { MobileShell } from "./src/mobile/MobileShell";
/** Native + Expo Go / full local web dev (report, history, dashboard, settings). */
export default function App() {
  return (
    <AppProviders>
      <MobileShell />
    </AppProviders>
  );
}