import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { z } from "zod";
import type { IssueType } from "../../domain/issueType.js";
import { isKnownIssueType, loadIssueTypeCatalog } from "../../domain/issueTypeRegistry.js";
import type { SubmitContactUseCase } from "../../application/submitContact.js";
import type { Authenticator, ListReportsQuery } from "../../application/ports.js";
import type { ProcessOutcome } from "../../application/processReport.js";
import type { SubmitReportUseCase } from "../../application/submitReport.js";
import type { ListReportsUseCase } from "../../application/listReports.js";
import type { GetHeatMapUseCase } from "../../application/getHeatMap.js";
import { LAYERS } from "../../application/getHeatMap.js";
import type { HeatLayer } from "../../application/heatCounts.js";
import { requireAuth, type AuthedRequest } from "./authMiddleware.js";
import { logger } from "../../infrastructure/logging/logger.js";
import { homePage, privacyPage } from "./publicPages.js";
import { mountAppReleases } from "./appReleases.js";
import { mountDashboardWeb } from "./dashboardWeb.js";

const SERVICE_NAME = "citizen-report-api";
const API_VERSION = "v1";

const submitSchema = z.object({
  issueType: z.string().refine(isKnownIssueType, { message: "Unknown issue type" }),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  note: z.string().max(2000).optional(),
  observedAt: z.string().datetime().optional(),
  photoBase64: z.string().max(15_000_000).optional(),
  photoContentType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
});

const listQuerySchema = z.object({
  issueType: z
    .string()
    .optional()
    .refine((v) => v === undefined || isKnownIssueType(v)),
  bbox: z.string().optional(),
  since: z.string().datetime().optional(),
  observedSince: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(5000).optional(),
});

/** Parses "minLng,minLat,maxLng,maxLat" into a bounding box. */
function parseBbox(bbox: string | undefined): ListReportsQuery["box"] | undefined {
  if (!bbox) return undefined;
  const parts = bbox.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return undefined;
  const [minLng, minLat, maxLng, maxLat] = parts;
  return { minLat, maxLat, minLng, maxLng };
}

const heatQuerySchema = z.object({
  layer: z.enum(LAYERS as [HeatLayer, ...HeatLayer[]]),
  issueType: z
    .string()
    .optional()
    .refine((v) => v === undefined || isKnownIssueType(v)),
  bbox: z.string().optional(),
  since: z.string().datetime().optional(),
});

export interface HealthStatus {
  status: "ok" | "degraded";
  service: string;
  version: string;
  time: string;
  checks?: Record<string, string>;
}

const contactSchema = z.object({
  name: z.string().max(200).optional(),
  subject: z.string().min(1).max(500),
  message: z.string().min(1).max(5000),
});

export interface HttpDeps {
  submit: SubmitReportUseCase;
  listReports: ListReportsUseCase;
  getHeatMap: GetHeatMapUseCase;
  submitContact: SubmitContactUseCase;
  authenticator: Authenticator;
  healthCheck?: () => Promise<Record<string, string>>;
}

async function buildHealthResponse(
  healthCheck?: () => Promise<Record<string, string>>,
): Promise<HealthStatus> {
  const base: HealthStatus = {
    status: "ok",
    service: SERVICE_NAME,
    version: API_VERSION,
    time: new Date().toISOString(),
  };
  if (!healthCheck) return base;
  try {
    const checks = await healthCheck();
    return { ...base, checks };
  } catch (err) {
    return {
      ...base,
      status: "degraded",
      checks: { database: err instanceof Error ? err.message : "unavailable" },
    };
  }
}

function requestLogMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on("finish", () => {
    if (req.path === "/health" || req.path === "/api/v1/health") return;
    const authed = req as AuthedRequest;
    logger.http("request", {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
      clientId: authed.principal?.clientId,
      deviceId: req.header("x-device-id") ?? undefined,
    });
  });
  next();
}

export function createHttpApp(deps: HttpDeps) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "20mb" }));
  app.use(requestLogMiddleware);

  const healthHandler = async (_req: Request, res: Response) => {
    const body = await buildHealthResponse(deps.healthCheck);
    res.status(body.status === "ok" ? 200 : 503).json(body);
  };

  app.get("/health", healthHandler);
  app.get("/api/v1/health", healthHandler);

  app.get("/", homePage);
  app.get("/privacy", privacyPage);
  mountAppReleases(app);

  app.get("/api/v1/issue-types", (_req: Request, res: Response) => {
    res.json({
      types: loadIssueTypeCatalog().map((t) => ({
        value: t.value,
        labelEn: t.labelEn,
        labelJa: t.labelJa,
        color: t.color,
        icon: t.icon,
        correlation: t.correlation,
      })),
    });
  });

  app.post("/api/v1/contact", async (req: Request, res: Response) => {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const result = await deps.submitContact.execute({
        deviceId: req.header("x-device-id") ?? undefined,
        name: parsed.data.name,
        subject: parsed.data.subject,
        message: parsed.data.message,
      });
      return res.status(201).json({ id: result.id, status: "received" });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : "Invalid contact message",
      });
    }
  });

  app.post(
    "/api/v1/reports",
    requireAuth(deps.authenticator),
    async (req: AuthedRequest, res: Response) => {
      const deviceId = req.header("x-device-id");
      if (!deviceId) {
        return res.status(400).json({ error: "Missing X-Device-Id header" });
      }

      const parsed = submitSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const body = parsed.data;

      const photo =
        body.photoBase64 && body.photoContentType
          ? {
              data: Buffer.from(body.photoBase64, "base64"),
              contentType: body.photoContentType,
            }
          : undefined;

      const result = await deps.submit.execute({
        deviceId,
        issueType: body.issueType as IssueType,
        location: { latitude: body.latitude, longitude: body.longitude },
        note: body.note,
        observedAt: body.observedAt,
        photo,
      });

      if (result.status === "discarded_duplicate") {
        return res.status(202).json({ status: "duplicate_discarded" });
      }

      return res.status(201).json({
        status: "accepted",
        report: {
          id: result.report.id,
          issueType: result.report.issueType,
          createdAt: result.report.createdAt,
        },
        correlation: summarizeProcessing(result.processing),
      });
    },
  );

  app.get(
    "/api/v1/reports",
    async (req: Request, res: Response) => {
      const parsed = listQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const { issueType, bbox, since, observedSince, limit } = parsed.data;
      const reports = await deps.listReports.execute({
        issueType: issueType as IssueType | undefined,
        box: parseBbox(bbox),
        since: since ? new Date(since) : undefined,
        observedSince: observedSince ? new Date(observedSince) : undefined,
        limit,
      });
      res.json(
        reports.map((r) => ({
          id: r.id,
          issueType: r.issueType,
          latitude: r.latitude,
          longitude: r.longitude,
          note: r.note,
          observedAt: r.observedAt,
          createdAt: r.createdAt,
        })),
      );
    },
  );

  app.get(
    "/api/v1/reports/heatmap",
    async (req: Request, res: Response) => {
      const parsed = heatQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      const { layer, issueType, bbox, since } = parsed.data;
      const box = parseBbox(bbox);
      if (bbox && !box) {
        return res.status(400).json({ error: "Invalid bbox" });
      }
      const bboxTuple = box
        ? ([box.minLng, box.minLat, box.maxLng, box.maxLat] as [
            number,
            number,
            number,
            number,
          ])
        : undefined;
      const cells = await deps.getHeatMap.execute({
        layer,
        issueType: issueType as IssueType | undefined,
        bbox: bboxTuple,
        since: since ? new Date(since) : undefined,
      });
      logger.heat("heatmap query", {
        layer,
        issueType,
        cellCount: cells.length,
      });
      res.json({
        layer,
        cells: cells.map((c) => ({ regionId: c.regionId, count: c.count })),
      });
    },
  );

  mountDashboardWeb(app);

  return app;
}

function summarizeProcessing(processing: ProcessOutcome) {
  if (processing.kind === "posted") {
    return {
      correlated: processing.phase !== "suspected",
      phase: processing.phase,
      matchedReportIds: processing.matchedReportIds,
      postUrl: processing.post.url,
    };
  }
  return { correlated: false };
}
