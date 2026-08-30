import { loadIssueTypeCatalog, type PostingRuleConfig } from "./issueTypeRegistry.js";
import type { Report } from "./report.js";

export type PostingPattern = PostingRuleConfig["pattern"];

export interface PostingRule {
  pattern: PostingPattern;
  useRoadRoute: boolean;
  maxReplyPosts: number;
}

const DEFAULT_RULE: PostingRule = {
  pattern: "correlation_map",
  useRoadRoute: false,
  maxReplyPosts: 0,
};

export function postingRuleFor(issueType: string): PostingRule {
  const entry = loadIssueTypeCatalog().find((t) => t.value === issueType);
  const cfg = entry?.posting;
  if (!cfg) return DEFAULT_RULE;
  return {
    pattern: cfg.pattern,
    useRoadRoute: cfg.useRoadRoute ?? false,
    maxReplyPosts: cfg.maxReplyPosts ?? 0,
  };
}

/** First-report suspected post (region text, optional photo). */
export function shouldPostSuspected(report: Report, priorSameTypeCount: number): boolean {
  const rule = postingRuleFor(report.issueType);
  if (priorSameTypeCount > 0) return false;
  switch (rule.pattern) {
    case "immediate_thread":
    case "suspected_confirm":
      return true;
    case "photo_or_pair":
      return Boolean(report.photoKey);
    default:
      return false;
  }
}

/** Confirmed map post on correlation. */
export function shouldPostConfirmedMap(
  report: Report,
  matchedCount: number,
  originAlreadyPosted: boolean,
): boolean {
  const rule = postingRuleFor(report.issueType);
  if (matchedCount < 1) return false;
  switch (rule.pattern) {
    case "correlation_map":
      return true;
    case "photo_or_pair":
      return !originAlreadyPosted;
    case "suspected_confirm":
      return true;
    case "immediate_thread":
      return false;
    default:
      return false;
  }
}

/** Single follow-up reply instead of a new top-level map post. */
export function shouldPostCorrelationReply(
  report: Report,
  extraSightings: number,
  origin: Report | null,
): boolean {
  const rule = postingRuleFor(report.issueType);
  if (!origin?.socialPostId || origin.socialFollowUpPosted) return false;
  if (rule.maxReplyPosts < 1 || extraSightings < 1) return false;
  return rule.pattern === "immediate_thread" || rule.pattern === "suspected_confirm";
}
