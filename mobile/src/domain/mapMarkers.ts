import type { IssueType } from "./issueTypes";

/**
 * react-native-maps on Android only accepts named pin colors — hex values crash
 * native code with "intValue() on a null object reference".
 */
export const ANDROID_MARKER_PIN_COLORS: Record<IssueType, string> = {
  illegal_garbage_dumping: "green",
  noise_nuisance: "purple",
  biker_gang: "red",
  accident: "orange",
  barbecue_without_following_rules: "yellow",
  bear_sighting: "brown",
};

export function androidMarkerPinColor(issueType: IssueType): string {
  return ANDROID_MARKER_PIN_COLORS[issueType] ?? "red";
}
