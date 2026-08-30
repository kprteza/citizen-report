import { findColocatedReports, findMovementMatches } from "../domain/correlation.js";
import { correlationStrategyFor } from "../domain/issueType.js";
import {
  composeColocationPost,
  composeCorrelationReplyPost,
  composeMovementPost,
  composeSuspectedPost,
} from "../domain/postContent.js";
import {
  postingRuleFor,
  shouldPostConfirmedMap,
  shouldPostCorrelationReply,
  shouldPostSuspected,
} from "../domain/postingPolicy.js";
import { reportLocation, type Report } from "../domain/report.js";
import { DEFAULT_CORRELATION_CONFIG, type CorrelationConfig } from "./config.js";
import type {
  MapRenderer,
  ReportRepository,
  SocialPoster,
  SocialPostResult,
} from "./ports.js";
import { logger } from "../infrastructure/logging/logger.js";
import { roadRouteBetween } from "../infrastructure/map/osrmRoute.js";

export type ProcessOutcome =
  | { kind: "skipped"; reason: "no_correlation_strategy" }
  | { kind: "no_match" }
  | {
      kind: "posted";
      phase: "suspected" | "confirmed" | "reply";
      matchedReportIds: string[];
      post: SocialPostResult;
    };

export interface ProcessReportDeps {
  repository: ReportRepository;
  mapRenderer: MapRenderer;
  socialPoster: SocialPoster;
  config?: CorrelationConfig;
  includeMapLinksInPosts?: boolean;
}

export class ProcessReportUseCase {
  private readonly config: CorrelationConfig;
  private readonly includeMapLinksInPosts: boolean;

  constructor(private readonly deps: ProcessReportDeps) {
    this.config = deps.config ?? DEFAULT_CORRELATION_CONFIG;
    this.includeMapLinksInPosts = deps.includeMapLinksInPosts ?? false;
  }

  async execute(report: Report): Promise<ProcessOutcome> {
    const strategy = correlationStrategyFor(report.issueType);
    if (strategy === "none") return { kind: "skipped", reason: "no_correlation_strategy" };

    const candidates = await this.loadCandidates(report, strategy);
    const priorCount = candidates.filter((c) => c.id !== report.id).length;

    if (shouldPostSuspected(report, priorCount)) {
      return this.postSuspected(report, []);
    }

    if (strategy === "movement") return this.processMovement(report, candidates);
    if (strategy === "colocation") return this.processColocation(report, candidates);
    return { kind: "skipped", reason: "no_correlation_strategy" };
  }

  private async loadCandidates(
    report: Report,
    strategy: "movement" | "colocation" | "none",
  ): Promise<Report[]> {
    if (strategy === "movement") {
      const { radiusKm, windowMs } = this.config.movement;
      const since = new Date(new Date(report.createdAt).getTime() - windowMs);
      return this.deps.repository.findCandidates({
        issueType: report.issueType,
        center: reportLocation(report),
        radiusKm,
        since,
      });
    }
    const { radiusMeters, windowMs } = this.config.colocation;
    const since = new Date(new Date(report.createdAt).getTime() - windowMs);
    return this.deps.repository.findCandidates({
      issueType: report.issueType,
      center: reportLocation(report),
      radiusKm: Math.max(radiusMeters / 1000, 0.1),
      since,
    });
  }

  private async postSuspected(
    report: Report,
    matchedReportIds: string[],
  ): Promise<ProcessOutcome> {
    const post = await this.deps.socialPoster.post({
      text: composeSuspectedPost({
        report,
        hasCitizenPhoto: Boolean(report.photoKey),
      }),
    });
    await this.deps.repository.recordSocialPost(report.id, {
      postId: post.id,
      postUrl: post.url,
    });
    logger.process("suspected post", { reportId: report.id, postId: post.id });
    return { kind: "posted", phase: "suspected", matchedReportIds, post };
  }

  private async processMovement(
    report: Report,
    candidates: Report[],
  ): Promise<ProcessOutcome> {
    const { radiusKm, maxSpeedKmh } = this.config.movement;
    const matches = findMovementMatches(report, candidates, { radiusKm, maxSpeedKmh });
    if (matches.length === 0) return { kind: "no_match" };

    const nearest = matches[0];
    const prior = nearest.prior;
    const rule = postingRuleFor(report.issueType);
    const routePoints = rule.useRoadRoute
      ? await roadRouteBetween(reportLocation(prior), reportLocation(report))
      : undefined;

    const image = await this.deps.mapRenderer.render({
      points: [reportLocation(prior), reportLocation(report)],
      drawPath: true,
      routePoints,
    });
    const post = await this.deps.socialPoster.post({
      text: composeMovementPost({
        target: report,
        prior,
        distanceKm: nearest.distanceKm,
        elapsedHours: nearest.elapsedHours,
        includeMapLinks: this.includeMapLinksInPosts,
      }),
      image,
    });
    await this.deps.repository.recordSocialPost(report.id, {
      postId: post.id,
      postUrl: post.url,
    });
    return {
      kind: "posted",
      phase: "confirmed",
      matchedReportIds: [prior.id, report.id],
      post,
    };
  }

  private async processColocation(
    report: Report,
    candidates: Report[],
  ): Promise<ProcessOutcome> {
    const { radiusMeters } = this.config.colocation;
    const colocated = findColocatedReports(report, candidates, radiusMeters);
    if (colocated.length === 0) return { kind: "no_match" };

    const group = [report, ...colocated].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    const origin = group.find((r) => r.socialPostId) ?? group[0];
    const originPosted = Boolean(origin.socialPostId);

    if (shouldPostCorrelationReply(report, colocated.length, origin)) {
      const confirmed = postingRuleFor(report.issueType).pattern === "suspected_confirm";
      const post = await this.deps.socialPoster.post({
        text: composeCorrelationReplyPost({
          report,
          extraCount: colocated.length,
          confirmed,
        }),
        replyToPostId: origin.socialPostId!,
        image: confirmed
          ? await this.deps.mapRenderer.render({
              points: group.map(reportLocation),
              drawPath: false,
            })
          : undefined,
      });
      await this.deps.repository.recordSocialPost(origin.id, {
        postId: post.id,
        postUrl: post.url,
        followUp: true,
      });
      return {
        kind: "posted",
        phase: "reply",
        matchedReportIds: group.map((r) => r.id),
        post,
      };
    }

    if (!shouldPostConfirmedMap(report, colocated.length, originPosted)) {
      return { kind: "no_match" };
    }

    const image = await this.deps.mapRenderer.render({
      points: [reportLocation(report), ...colocated.map(reportLocation)],
      drawPath: false,
    });
    const post = await this.deps.socialPoster.post({
      text: composeColocationPost({
        target: report,
        others: colocated,
        includeMapLinks: this.includeMapLinksInPosts,
      }),
      image,
    });
    await this.deps.repository.recordSocialPost(report.id, {
      postId: post.id,
      postUrl: post.url,
    });
    return {
      kind: "posted",
      phase: "confirmed",
      matchedReportIds: group.map((r) => r.id),
      post,
    };
  }
}
