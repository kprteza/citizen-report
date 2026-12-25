import { dedupePolicyFor, isDuplicate } from "../domain/dedupe.js";
import type { GeoPoint } from "../domain/geo.js";
import type { IssueType } from "../domain/issueType.js";
import type { Report, ReportInput } from "../domain/report.js";
import { resolveRegion } from "../infrastructure/regions/resolveRegion.js";
import type { ProcessOutcome, ProcessReportUseCase } from "./processReport.js";
import { incrementHeatForReport } from "./getHeatMap.js";
import type { HeatCountRepository } from "./heatCounts.js";
import type { Clock, IdGenerator, ImageStore, ReportRepository } from "./ports.js";
import { logger } from "../infrastructure/logging/logger.js";

export interface SubmitReportInput extends ReportInput {
  photo?: { data: Buffer; contentType: string };
}

export type SubmitResult =
  | { status: "discarded_duplicate" }
  | { status: "accepted"; report: Report; processing: ProcessOutcome };

export interface SubmitReportDeps {
  repository: ReportRepository;
  heatCounts?: HeatCountRepository;
  imageStore?: ImageStore;
  clock: Clock;
  idGenerator: IdGenerator;
  processor: ProcessReportUseCase;
  country: string;
}

export class SubmitReportUseCase {
  constructor(private readonly deps: SubmitReportDeps) {}

  async execute(input: SubmitReportInput): Promise<SubmitResult> {
    const now = this.deps.clock.now();

    if (await this.isDuplicate(input, input.location, now)) {
      logger.submit("duplicate discarded", {
        deviceId: input.deviceId,
        issueType: input.issueType,
        lat: input.location.latitude,
        lng: input.location.longitude,
      });
      return { status: "discarded_duplicate" };
    }

    const photoKey = await this.storePhoto(input);
    const region = resolveRegion(input.location);
    const report: Report = {
      id: this.deps.idGenerator.next(),
      deviceId: input.deviceId,
      issueType: input.issueType,
      latitude: input.location.latitude,
      longitude: input.location.longitude,
      note: input.note?.trim() ? input.note.trim() : null,
      photoKey,
      observedAt: this.resolveObservedAt(input, now),
      createdAt: now.toISOString(),
      country: this.deps.country,
      isCorrelated: false,
      macroRegionCode: region.macroRegionCode,
      prefectureCode: region.prefectureCode,
      municipalityLgCode: region.municipalityLgCode,
    };

    await this.deps.repository.save(report);
    logger.submit("report saved", {
      reportId: report.id,
      deviceId: report.deviceId,
      issueType: report.issueType,
      prefectureCode: report.prefectureCode,
      municipalityLgCode: report.municipalityLgCode,
      hasPhoto: Boolean(report.photoKey),
    });

    const processing = await this.deps.processor.execute(report);

    // Any report that correlated with an earlier one (biker-gang follow-on or an
    // additional report of the same stationary issue) is not a unique issue, so
    // dashboards ignore it. The first report of an issue stays isCorrelated=false.
    if (processing.kind === "posted" && processing.phase !== "suspected") {
      report.isCorrelated = true;
      await this.deps.repository.markCorrelated(report.id);
      logger.submit("report correlated", {
        reportId: report.id,
        phase: processing.phase,
        matchedReportIds: processing.matchedReportIds,
      });
    } else if (this.deps.heatCounts && !this.deps.repository.maintainsHeatRollups) {
      await incrementHeatForReport(this.deps.heatCounts, report);
    }

    if (processing.kind === "posted" && processing.phase === "suspected") {
      logger.submit("suspected post created", {
        reportId: report.id,
        postUrl: processing.post.url,
      });
    }

    logger.submit("report accepted", {
      reportId: report.id,
      issueType: report.issueType,
      isCorrelated: report.isCorrelated,
      processing: processing.kind,
    });

    return { status: "accepted", report, processing };
  }

  private async isDuplicate(
    input: SubmitReportInput,
    center: GeoPoint,
    now: Date,
  ): Promise<boolean> {
    const policy = dedupePolicyFor(input.issueType as IssueType);
    const since = new Date(now.getTime() - policy.windowMs);
    const candidates = await this.deps.repository.findCandidates({
      issueType: input.issueType as IssueType,
      center,
      radiusKm: Math.max(policy.radiusMeters / 1000, 0.05),
      since,
    });
    return isDuplicate(input, candidates, now, policy);
  }

  /** Trust a client-provided observation time only if it is a valid, non-future date. */
  private resolveObservedAt(input: SubmitReportInput, now: Date): string {
    if (!input.observedAt) return now.toISOString();
    const parsed = new Date(input.observedAt);
    if (Number.isNaN(parsed.getTime())) return now.toISOString();
    if (parsed.getTime() > now.getTime()) return now.toISOString();
    return parsed.toISOString();
  }

  private async storePhoto(input: SubmitReportInput): Promise<string | null> {
    if (!input.photo) return input.photoKey ?? null;
    if (!this.deps.imageStore) return null;
    const stored = await this.deps.imageStore.put(
      input.photo.data,
      input.photo.contentType,
    );
    return stored.key;
  }
}
