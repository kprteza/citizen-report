/** Bundled fallback when the API is unreachable. Server catalog is authoritative. */
export interface IssueTypeDef {
  value: string;
  color: string;
  icon: string;
  labelEn: string;
  labelJa: string;
}

export type IssueType = string;

export const BUNDLED_ISSUE_TYPES: IssueTypeDef[] = [
  {
    value: "illegal_garbage_dumping",
    color: "#16a34a",
    icon: "trash",
    labelEn: "Illegal garbage dumping",
    labelJa: "不法投棄ゴミ",
  },
  {
    value: "noise_nuisance",
    color: "#7c3aed",
    icon: "musical-notes",
    labelEn: "Loud music / noise nuisance",
    labelJa: "騒音・騒音被害",
  },
  {
    value: "biker_gang",
    color: "#dc2626",
    icon: "speedometer",
    labelEn: "Loud biker gang",
    labelJa: "暴走族・バイカー集団",
  },
  {
    value: "accident",
    color: "#ea580c",
    icon: "warning",
    labelEn: "Accident",
    labelJa: "事故",
  },
  {
    value: "barbecue_without_following_rules",
    color: "#d97706",
    icon: "flame",
    labelEn: "Barbecue without following rules",
    labelJa: "ルール無視のバーベキュー",
  },
  {
    value: "bear_sighting",
    color: "#92400e",
    icon: "paw",
    labelEn: "Bear sighting",
    labelJa: "クマ目撃",
  },
  {
    value: "arson",
    color: "#b91c1c",
    icon: "bonfire",
    labelEn: "Suspected arson",
    labelJa: "放火の疑い",
  },
];

export const DEFAULT_ISSUE_ICON = "ellipse";
export const DEFAULT_ISSUE_COLOR = "#64748b";

export function issueTypeLabel(def: IssueTypeDef, locale: string): string {
  return locale === "ja" ? def.labelJa : def.labelEn;
}

export function findIssueTypeDef(
  defs: IssueTypeDef[],
  value: string,
): IssueTypeDef | undefined {
  return defs.find((d) => d.value === value);
}

/** @deprecated Use useIssueTypes().defs */
export const ISSUE_TYPE_DEFS = BUNDLED_ISSUE_TYPES;

/** @deprecated Use dynamic catalog */
export const ISSUE_TYPES = BUNDLED_ISSUE_TYPES.map((d) => d.value);

export function issueTypeDef(value: string, defs = BUNDLED_ISSUE_TYPES): IssueTypeDef {
  const def = findIssueTypeDef(defs, value);
  if (!def) {
    return {
      value,
      color: DEFAULT_ISSUE_COLOR,
      icon: DEFAULT_ISSUE_ICON,
      labelEn: value,
      labelJa: value,
    };
  }
  return def;
}
