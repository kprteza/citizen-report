import NetInfo from "@react-native-community/netinfo";
import { submitContact, type ReportClientConfig } from "../api/reportClient";
import { contactQueueStore, type QueuedContact } from "./contactQueueStore";

export async function flushContactQueue(
  config: ReportClientConfig,
): Promise<{ sent: string[]; failed: string[] }> {
  const state = await NetInfo.fetch();
  if (!state.isConnected) return { sent: [], failed: [] };

  const sent: string[] = [];
  const failed: string[] = [];
  for (const item of await contactQueueStore.all()) {
    try {
      await submitContact(config, {
        name: item.name,
        subject: item.subject,
        message: item.message,
      });
      await contactQueueStore.remove(item.id);
      sent.push(item.id);
    } catch {
      failed.push(item.id);
      break;
    }
  }
  return { sent, failed };
}

export async function enqueueContact(
  item: Omit<QueuedContact, "id" | "createdAt"> & { id?: string },
): Promise<QueuedContact> {
  const queued: QueuedContact = {
    id: item.id ?? `contact-${Date.now()}`,
    name: item.name,
    subject: item.subject,
    message: item.message,
    createdAt: new Date().toISOString(),
  };
  await contactQueueStore.add(queued);
  return queued;
}
