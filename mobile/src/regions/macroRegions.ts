/** Japan macro-regions (地方) for the region picker. */
export interface MacroRegion {
  code: string;
  prefectureCodes: string[];
}

export const MACRO_REGIONS: MacroRegion[] = [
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
];

export function macroRegionForPrefecture(prefectureCode: string): MacroRegion | undefined {
  return MACRO_REGIONS.find((macro) => macro.prefectureCodes.includes(prefectureCode));
}

export function getMacroRegion(code: string): MacroRegion | undefined {
  return MACRO_REGIONS.find((macro) => macro.code === code);
}
