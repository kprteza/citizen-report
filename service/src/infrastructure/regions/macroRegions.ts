/** Japan macro-regions (地方) — mirrors mobile/src/regions/macroRegions.ts */
export const MACRO_REGIONS = [
  { code: "hokkaido", prefectureCodes: ["hokkaido"] },
  {
    code: "tohoku",
    prefectureCodes: ["aomori", "iwate", "miyagi", "akita", "yamagata", "fukushima"],
  },
  {
    code: "kanto",
    prefectureCodes: [
      "ibaraki",
      "tochigi",
      "gunma",
      "saitama",
      "chiba",
      "tokyo",
      "kanagawa",
    ],
  },
  {
    code: "chubu",
    prefectureCodes: [
      "niigata",
      "toyama",
      "ishikawa",
      "fukui",
      "yamanashi",
      "nagano",
      "gifu",
      "shizuoka",
      "aichi",
    ],
  },
  {
    code: "kansai",
    prefectureCodes: ["mie", "shiga", "kyoto", "osaka", "hyogo", "nara", "wakayama"],
  },
  {
    code: "chugoku",
    prefectureCodes: ["tottori", "shimane", "okayama", "hiroshima", "yamaguchi"],
  },
  { code: "shikoku", prefectureCodes: ["tokushima", "kagawa", "ehime", "kochi"] },
  {
    code: "kyushu",
    prefectureCodes: [
      "fukuoka",
      "saga",
      "nagasaki",
      "kumamoto",
      "oita",
      "miyazaki",
      "kagoshima",
    ],
  },
  { code: "okinawa", prefectureCodes: ["okinawa"] },
] as const;

export type MacroRegionCode = (typeof MACRO_REGIONS)[number]["code"];

export function macroRegionForPrefecture(prefectureCode: string): string | undefined {
  return MACRO_REGIONS.find((m) =>
    (m.prefectureCodes as readonly string[]).includes(prefectureCode),
  )?.code;
}
