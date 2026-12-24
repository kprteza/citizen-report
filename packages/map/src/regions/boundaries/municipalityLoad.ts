import type { BoundaryShape } from "./types";

const municipalities: Record<string, BoundaryShape> = {};
const loadedPrefs = new Set<string>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

export function getLoadedMunicipalityBoundary(lgCode: string): BoundaryShape | undefined {
  return municipalities[lgCode];
}

export function municipalityPrefectureLoaded(prefCode: string): boolean {
  return loadedPrefs.has(prefCode);
}

/** Test-only: drop loaded municipality rings so a later import is cold again. */
export function resetMunicipalityBoundariesForTests(): void {
  for (const key of Object.keys(municipalities)) delete municipalities[key];
  loadedPrefs.clear();
  inflight.clear();
}

export function subscribeMunicipalityBoundaries(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

async function importPrefectureMunicipalities(
  code: string,
): Promise<Record<string, BoundaryShape>> {
  switch (code) {
    case "hokkaido":
      return (await import("./municipalities/hokkaido.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "aomori":
      return (await import("./municipalities/aomori.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "iwate":
      return (await import("./municipalities/iwate.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "miyagi":
      return (await import("./municipalities/miyagi.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "akita":
      return (await import("./municipalities/akita.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "yamagata":
      return (await import("./municipalities/yamagata.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "fukushima":
      return (await import("./municipalities/fukushima.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "ibaraki":
      return (await import("./municipalities/ibaraki.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "tochigi":
      return (await import("./municipalities/tochigi.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "gunma":
      return (await import("./municipalities/gunma.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "saitama":
      return (await import("./municipalities/saitama.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "chiba":
      return (await import("./municipalities/chiba.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "tokyo":
      return (await import("./municipalities/tokyo.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "kanagawa":
      return (await import("./municipalities/kanagawa.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "niigata":
      return (await import("./municipalities/niigata.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "toyama":
      return (await import("./municipalities/toyama.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "ishikawa":
      return (await import("./municipalities/ishikawa.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "fukui":
      return (await import("./municipalities/fukui.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "yamanashi":
      return (await import("./municipalities/yamanashi.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "nagano":
      return (await import("./municipalities/nagano.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "gifu":
      return (await import("./municipalities/gifu.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "shizuoka":
      return (await import("./municipalities/shizuoka.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "aichi":
      return (await import("./municipalities/aichi.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "mie":
      return (await import("./municipalities/mie.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "shiga":
      return (await import("./municipalities/shiga.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "kyoto":
      return (await import("./municipalities/kyoto.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "osaka":
      return (await import("./municipalities/osaka.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "hyogo":
      return (await import("./municipalities/hyogo.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "nara":
      return (await import("./municipalities/nara.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "wakayama":
      return (await import("./municipalities/wakayama.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "tottori":
      return (await import("./municipalities/tottori.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "shimane":
      return (await import("./municipalities/shimane.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "okayama":
      return (await import("./municipalities/okayama.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "hiroshima":
      return (await import("./municipalities/hiroshima.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "yamaguchi":
      return (await import("./municipalities/yamaguchi.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "tokushima":
      return (await import("./municipalities/tokushima.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "kagawa":
      return (await import("./municipalities/kagawa.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "ehime":
      return (await import("./municipalities/ehime.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "kochi":
      return (await import("./municipalities/kochi.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "fukuoka":
      return (await import("./municipalities/fukuoka.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "saga":
      return (await import("./municipalities/saga.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "nagasaki":
      return (await import("./municipalities/nagasaki.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "kumamoto":
      return (await import("./municipalities/kumamoto.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "oita":
      return (await import("./municipalities/oita.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    case "miyazaki":
      return (await import("./municipalities/miyazaki.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "kagoshima":
      return (await import("./municipalities/kagoshima.generated.json"))
        .default as unknown as Record<string, BoundaryShape>;
    case "okinawa":
      return (await import("./municipalities/okinawa.generated.json")).default as unknown as Record<
        string,
        BoundaryShape
      >;
    default:
      return {};
  }
}

async function loadOnePrefecture(code: string): Promise<void> {
  if (loadedPrefs.has(code)) return;
  const existing = inflight.get(code);
  if (existing) return existing;
  const pending = importPrefectureMunicipalities(code).then((pack) => {
    Object.assign(municipalities, pack);
    loadedPrefs.add(code);
    inflight.delete(code);
    notify();
  });
  inflight.set(code, pending);
  return pending;
}

/** Load municipality outlines for these prefectures. No-op for ones already in memory. */
export async function loadMunicipalitiesForPrefectures(codes: string[]): Promise<void> {
  const unique = [...new Set(codes.filter(Boolean))];
  if (!unique.length) return;
  await Promise.all(unique.map((code) => loadOnePrefecture(code)));
}

export async function loadAllMunicipalityBoundaries(): Promise<void> {
  await loadMunicipalitiesForPrefectures([
    "hokkaido",
    "aomori",
    "iwate",
    "miyagi",
    "akita",
    "yamagata",
    "fukushima",
    "ibaraki",
    "tochigi",
    "gunma",
    "saitama",
    "chiba",
    "tokyo",
    "kanagawa",
    "niigata",
    "toyama",
    "ishikawa",
    "fukui",
    "yamanashi",
    "nagano",
    "gifu",
    "shizuoka",
    "aichi",
    "mie",
    "shiga",
    "kyoto",
    "osaka",
    "hyogo",
    "nara",
    "wakayama",
    "tottori",
    "shimane",
    "okayama",
    "hiroshima",
    "yamaguchi",
    "tokushima",
    "kagawa",
    "ehime",
    "kochi",
    "fukuoka",
    "saga",
    "nagasaki",
    "kumamoto",
    "oita",
    "miyazaki",
    "kagoshima",
    "okinawa",
  ]);
}
