import { useCallback, useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { clientConfig } from "../config";
import { historyToRecentSubmissions } from "../history/dedupeHistory";
import { historyStore } from "../history/historyStore";
import { flushReportQueue } from "../queue/flushQueue";
import { reportQueueStore } from "../queue/reportQueueStore";
import type { QueuedReport } from "../queue/types";

interface QueueFlushHandlers {
  onSynced: (results: Awaited<ReturnType<typeof flushReportQueue>>["synced"]) => void;
  onFailed: (failures: Awaited<ReturnType<typeof flushReportQueue>>["failed"]) => void;
}

export function useReportQueue(deviceId: string | null, handlers: QueueFlushHandlers) {
  const [pending, setPending] = useState<QueuedReport[]>([]);

  const reload = useCallback(async () => {
    setPending(await reportQueueStore.all());
  }, []);

  const flush = useCallback(async () => {
    if (!deviceId) return;
    const net = await NetInfo.fetch();
    if (!net.isConnected) return;

    const historyEntries = await historyStore.all();
    const { synced, failed } = await flushReportQueue(clientConfig(deviceId), {
      getRecentSubmissions: (excludeHistoryId) =>
        historyToRecentSubmissions(historyEntries, excludeHistoryId),
    });
    if (synced.length) handlers.onSynced(synced);
    if (failed.length) handlers.onFailed(failed);
    await reload();
  }, [deviceId, handlers, reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!deviceId) return;
    void flush();
    const unsub = NetInfo.addEventListener((state) => {
      if (state.isConnected) void flush();
    });
    return unsub;
  }, [deviceId, flush]);

  return { pendingCount: pending.length, reload, flush };
}
