import AsyncStorage from "@react-native-async-storage/async-storage";

export const CONTACT_QUEUE_KEY = "citizen-report.contact-queue.v1";

export interface QueuedContact {
  id: string;
  name?: string;
  subject: string;
  message: string;
  createdAt: string;
}

export function parseContactQueue(raw: string | null): QueuedContact[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as QueuedContact[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const contactQueueStore = {
  async all(): Promise<QueuedContact[]> {
    return parseContactQueue(await AsyncStorage.getItem(CONTACT_QUEUE_KEY));
  },

  async add(item: QueuedContact): Promise<QueuedContact[]> {
    const items = await this.all();
    const next = [item, ...items.filter((q) => q.id !== item.id)];
    await AsyncStorage.setItem(CONTACT_QUEUE_KEY, JSON.stringify(next));
    return next;
  },

  async remove(id: string): Promise<QueuedContact[]> {
    const next = (await this.all()).filter((q) => q.id !== id);
    await AsyncStorage.setItem(CONTACT_QUEUE_KEY, JSON.stringify(next));
    return next;
  },
};
