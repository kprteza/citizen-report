import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CorrelationStrategy } from "./issueType.js";

export type PostingPattern =
  | "correlation_map"
  | "photo_or_pair"
  | "immediate_thread"
  | "suspected_confirm";

export interface PostingRuleConfig {
  pattern: PostingPattern;
  useRoadRoute?: boolean;
  maxReplyPosts?: number;
}

export interface IssueTypeConfig {
  value: string;
  correlation: CorrelationStrategy;
  color: string;
  icon: string;
  labelEn: string;
  labelJa: string;
  posting?: PostingRuleConfig;
}

let cached: IssueTypeConfig[] | null = null;

function configPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "../../config/issue-types.json");
}

/** Loads issue types from config/issue-types.json (hot-reload on each call in dev). */
export function loadIssueTypeCatalog(): IssueTypeConfig[] {
  if (cached && process.env.NODE_ENV === "production") return cached;
  const raw = readFileSync(configPath(), "utf8");
  const parsed = JSON.parse(raw) as IssueTypeConfig[];
  cached = parsed;
  return parsed;
}

export function isKnownIssueType(value: unknown): value is string {
  return typeof value === "string" && loadIssueTypeCatalog().some((t) => t.value === value);
}

export function correlationStrategyFor(value: string): CorrelationStrategy {
  const entry = loadIssueTypeCatalog().find((t) => t.value === value);
  return entry?.correlation ?? "none";
}

export function issueTypeValues(): string[] {
  return loadIssueTypeCatalog().map((t) => t.value);
}

export function labelJaFor(value: string): string {
  const entry = loadIssueTypeCatalog().find((t) => t.value === value);
  return entry?.labelJa ?? value;
}
