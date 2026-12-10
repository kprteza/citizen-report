import { useEffect } from "react";
import { maybePromptApkUpdate } from "./apkUpdate";
import { checkForOtaUpdate } from "./otaUpdate";

/** Runs OTA check first, then optional full APK version prompt (preview / sideload). */
export function useAppUpdates(): void {
  useEffect(() => {
    void (async () => {
      await checkForOtaUpdate();
      await maybePromptApkUpdate();
    })();
  }, []);
}