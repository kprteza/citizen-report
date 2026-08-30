import AsyncStorage from "@react-native-async-storage/async-storage";
import { QUEUE_STORAGE_KEY, parseQueue, type QueuedReport } from "./types";

export const reportQueueStore = {
  async all(): Promise<QueuedReport[]> {
    return parseQueue(await AsyncStorage.getItem(QUEUE_STORAGE_KEY));
  },

  async add(item: QueuedReport): Promise<QueuedReport[]> {
    const items = await this.all();
    const next = [item, ...items.filter((q) => q.id !== item.id)];
    await AsyncStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(next));
    return next;
  },

  async remove(id: string): Promise<QueuedReport[]> {
    const next = (await this.all()).filter((q) => q.id !== id);
    await AsyncStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(next));
    return next;
  },

  async clear(): Promise<void> {
    await AsyncStorage.removeItem(QUEUE_STORAGE_KEY);
  },
};
