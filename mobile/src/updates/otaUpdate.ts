import * as Updates from "expo-updates";
import { UPDATES_ENABLED } from "../config";

/** Pull JS bundle updates from the self-hosted Expo Updates server. */
export async function checkForOtaUpdate(): Promise<void> {
  if (__DEV__ || !UPDATES_ENABLED) return;
  if (!Updates.isEnabled) return;

  try {
    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) return;
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
  } catch {
    // Tunnel or update server down — keep running the embedded bundle.
  }
}