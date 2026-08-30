import { labelJaFor } from "./issueTypeRegistry.js";
import { googleMapsPoint, googleMapsRoute } from "./mapLinks.js";
import type { Report } from "./report.js";
import { reportLocation } from "./report.js";

const BRAND = "【シチズン・レポート】";

/** Human-readable region for suspected posts (prefecture / municipality code). */
export function regionLabelJa(report: Report): string {
  if (report.prefectureCode) {
    return report.prefectureCode.replace(/_/g, " ");
  }
  return "該当地域";
}

/** Suspected first report — region only, optional anonymous citizen photo note. */
export function composeSuspectedPost(params: {
  report: Report;
  hasCitizenPhoto: boolean;
}): string {
  const { report, hasCitizenPhoto } = params;
  const label = labelJaFor(report.issueType);
  const region = regionLabelJa(report);
  const photoNote = hasCitizenPhoto ? "匿名の市民から写真付きで情報を受け取りました。" : "";
  return (
    `${BRAND}${region}で${label}の通報を受け付けました。${photoNote}` +
    `ご確認をお願いします。`
  );
}

/** Thread reply after more correlated sightings (bear / arson). */
export function composeCorrelationReplyPost(params: {
  report: Report;
  extraCount: number;
  confirmed: boolean;
}): string {
  const { report, extraCount, confirmed } = params;
  const label = labelJaFor(report.issueType);
  if (confirmed) {
    return `${BRAND}同一地点で${label}の通報が追加されました（計${extraCount + 1}件）。添付地図をご確認ください。`;
  }
  return `${BRAND}${label}について、あと${extraCount}件の目撃情報がありました。`;
}

/**
 * Compose the X post (Japanese) for a correlated mobile nuisance moving between
 * two points. Map location is either linked (Google Maps) or shown only in the
 * attached image, depending on `includeMapLinks`.
 */
export function composeMovementPost(params: {
  target: Report;
  prior: Report;
  distanceKm: number;
  elapsedHours: number;
  includeMapLinks: boolean;
}): string {
  const { target, prior, distanceKm, elapsedHours, includeMapLinks } = params;
  const label = labelJaFor(target.issueType);
  const minutes = Math.round(elapsedHours * 60);
  const lead =
    `${BRAND}${label}の可能性：約${distanceKm.toFixed(1)}km・${minutes}分以内に2件の目撃が関連しました。`;
  if (includeMapLinks) {
    const routeUrl = googleMapsRoute(reportLocation(prior), reportLocation(target));
    const latestUrl = googleMapsPoint(reportLocation(target));
    return `${lead}ルート地図 ${routeUrl} 最新地点 ${latestUrl}。ご確認をお願いします。`;
  }
  return `${lead}添付地図をご確認ください。`;
}

/**
 * Compose the X post (Japanese) for co-located reports of the same stationary issue.
 */
export function composeColocationPost(params: {
  target: Report;
  others: Report[];
  includeMapLinks: boolean;
}): string {
  const { target, others, includeMapLinks } = params;
  const label = labelJaFor(target.issueType);
  const count = others.length + 1;
  const lead = `${BRAND}同一地点で${label}の通報が${count}件ありました。`;
  if (includeMapLinks) {
    const mapUrl = googleMapsPoint(reportLocation(target));
    return `${lead}地図 ${mapUrl} ご確認をお願いします。`;
  }
  return `${lead}添付地図をご確認ください。`;
}
