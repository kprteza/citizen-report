import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchHeatMap, type HeatMapCell } from "../api/reportClient";
import { apiConfig } from "../config";
import { JAPAN_BOOT_STORAGE_KEY } from "../../../packages/map/src/japanBootPreview";
import { countToColor, rollupMunicipalityHeat } from "../../../packages/map/src/mapDensity";
import { heatQueryKey } from "./mapDensity";

const STORAGE_KEY = "citizen-report.heat.nationwide.v1";

export interface HeatCountDisk {
  version: 1;
  byKey: Record<string, HeatMapCell[]>;
}

const memory = new Map<string, HeatMapCell[]>();
let diskHydrated = false;
const inflight = new Map<string, Promise<HeatMapCell[]>>();

export function nationwideMunicipalityKey(issueFilter: string, since?: string): string {
  return heatQueryKey(issueFilter, "municipality", since);
}

export function parseHeatCountDisk(raw: string | null): HeatCountDisk | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as HeatCountDisk;
    if (parsed?.version !== 1 || !parsed.byKey || typeof parsed.byKey !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function applyDisk(raw: string | null): void {
  const parsed = parseHeatCountDisk(raw);
  if (!parsed) return;
  for (const [key, cells] of Object.entries(parsed.byKey)) {
    if (Array.isArray(cells) && !memory.has(key)) memory.set(key, cells);
  }
}

function hydrateFromLocalStorageSync(): void {
  try {
    if (typeof localStorage === "undefined") return;
    applyDisk(localStorage.getItem(STORAGE_KEY));
    diskHydrated = true;
  } catch {
    /* private mode */
  }
}

hydrateFromLocalStorageSync();

export function getCachedNationwideHeat(issueFilter: string, since?: string): HeatMapCell[] | undefined {
  return memory.get(nationwideMunicipalityKey(issueFilter, since));
}

export function rememberNationwideHeat(
  issueFilter: string,
  since: string | undefined,
  cells: HeatMapCell[],
): void {
  memory.set(nationwideMunicipalityKey(issueFilter, since), cells);
  void persistHeatCountDisk();
}

function persistBootMacroColors(): void {
  const cells = memory.get(nationwideMunicipalityKey("all")) ?? [];
  const rolled = rollupMunicipalityHeat(
    cells.map((cell) => ({ regionId: cell.regionId, count: cell.count })),
  );
  const boot: Record<string, string> = {};
  for (const row of rolled.macro) boot[row.regionId] = countToColor(row.count);
  const json = JSON.stringify(boot);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(JAPAN_BOOT_STORAGE_KEY, json);
  } catch {
    /* quota / private */
  }
  void AsyncStorage.setItem(JAPAN_BOOT_STORAGE_KEY, json).catch(() => undefined);
}

async function persistHeatCountDisk(): Promise<void> {
  const payload: HeatCountDisk = {
    version: 1,
    byKey: Object.fromEntries(memory.entries()),
  };
  const json = JSON.stringify(payload);
  persistBootMacroColors();
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, json);
  } catch {
    /* quota / private */
  }
  try {
    await AsyncStorage.setItem(STORAGE_KEY, json);
  } catch {
    /* tests / missing native module */
  }
}

/** Native: fill memory from AsyncStorage. Web already hydrated synchronously. */
export async function hydrateHeatCountCache(): Promise<void> {
  if (diskHydrated) return;
  try {
    applyDisk(await AsyncStorage.getItem(STORAGE_KEY));
  } catch {
    /* tests / missing native module */
  }
  diskHydrated = true;
}

export function startNationwideHeatFetch(
  issueFilter = "all",
  since?: string,
  signal?: AbortSignal,
): Promise<HeatMapCell[]> {
  const key = nationwideMunicipalityKey(issueFilter, since);
  const existing = inflight.get(key);
  if (existing) return existing;
  const issueType = issueFilter === "all" ? undefined : issueFilter;
  const promise = fetchHeatMap(
    apiConfig(),
    { layer: "municipality", issueType, since },
    fetch,
    signal,
  )
    .then((cells) => {
      rememberNationwideHeat(issueFilter, since, cells);
      return cells;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

/** Kick the default all-time nationwide fetch as soon as the app module loads. */
export function prefetchDefaultNationwideHeat(): void {
  void hydrateHeatCountCache();
  void startNationwideHeatFetch("all").catch(() => {
    /* Dashboard retries; avoid an unhandled rejection on cold start. */
  });
}

/** Test-only. */
export function resetHeatCountStoreForTests(): void {
  memory.clear();
  inflight.clear();
  diskHydrated = false;
}
