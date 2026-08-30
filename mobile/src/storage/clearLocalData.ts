import AsyncStorage from "@react-native-async-storage/async-storage";
import { historyStore } from "../history/historyStore";
import { reportQueueStore } from "../queue/reportQueueStore";
import { clearIssueTypeCache } from "../domain/IssueTypesProvider";

const CONTACT_QUEUE_KEY = "citizen-report.contact-queue.v1";

/** Clears queued API data and hides local history (reports retained, photos stripped). */
export async function clearLocalData(): Promise<void> {
  await historyStore.hideAllAndStripPhotos();
  await reportQueueStore.clear();
  await clearIssueTypeCache();
  await AsyncStorage.removeItem(CONTACT_QUEUE_KEY);
}

/** @deprecated Use clearLocalData */
export async function clearLocalHistory(): Promise<void> {
  await clearLocalData();
}

/** @deprecated Use clearLocalData */
export async function clearLocalCache(): Promise<void> {
  await clearLocalData();
}
