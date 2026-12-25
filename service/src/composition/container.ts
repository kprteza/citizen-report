import pg from "pg";
import {
  DEFAULT_CORRELATION_CONFIG,
  type CorrelationConfig,
} from "../application/config.js";
import type { ImageStore, MapRenderer, ReportRepository } from "../application/ports.js";
import { ProcessReportUseCase } from "../application/processReport.js";
import { SubmitReportUseCase } from "../application/submitReport.js";
import { ListReportsUseCase } from "../application/listReports.js";
import { GetHeatMapUseCase } from "../application/getHeatMap.js";
import { ApiKeyAuthenticator, type ApiKeyMap } from "../infrastructure/auth/apiKeyAuthenticator.js";
import {
  FakeMapRenderer,
  InMemoryImageStore,
  RandomIdGenerator,
  SystemClock,
} from "../infrastructure/fakes.js";
import { InMemoryReportRepository } from "../infrastructure/repositories/inMemoryReportRepository.js";
import {
  PostgresReportRepository,
  ensureSchema,
} from "../infrastructure/repositories/postgresReportRepository.js";
import { PostgresHeatCountRepository } from "../infrastructure/repositories/postgresHeatCountRepository.js";
import { InMemoryHeatCountRepository } from "../infrastructure/repositories/inMemoryHeatCountRepository.js";
import type { HeatCountRepository } from "../application/heatCounts.js";
import { seedReportsIfEmpty } from "../infrastructure/repositories/seedReports.js";
import { isProductionEnvironment } from "../infrastructure/repositories/seedGuard.js";
import { StaticMapRenderer } from "../infrastructure/map/staticMapRenderer.js";
import { OsmStaticMapRenderer } from "../infrastructure/map/osmStaticMapRenderer.js";
import { createHttpApp } from "../interfaces/http/server.js";
import { SubmitContactUseCase } from "../application/submitContact.js";
import {
  InMemoryContactMessageRepository,
  PostgresContactMessageRepository,
  ensureContactSchema,
} from "../infrastructure/repositories/postgresContactRepository.js";
import { logger } from "../infrastructure/logging/logger.js";
import { buildSocialPoster } from "../infrastructure/social/buildSocialPoster.js";
import { readXPostIncludeMapLinks } from "../infrastructure/social/xPostConfig.js";
import type { Express } from "express";

type Env = Record<string, string | undefined>;

export interface Container {
  app: Express;
  repository: ReportRepository;
  /** Runs one-time startup work (e.g. DB schema). */
  init(): Promise<void>;
  /** Releases resources (e.g. DB pool). */
  shutdown(): Promise<void>;
}

function parseApiTokens(raw: string | undefined): ApiKeyMap {
  if (!raw) return { "dev-mobile-token": "dev-mobile-app" };
  const map: ApiKeyMap = {};
  for (const pair of raw.split(",")) {
    const [token, client] = pair.split(":");
    if (token && client) map[token.trim()] = client.trim();
  }
  return map;
}

export function buildContainer(env: Env = process.env): Container {
  const country = env.COUNTRY ?? "JP";
  const config: CorrelationConfig = DEFAULT_CORRELATION_CONFIG;

  const { repository, heatCounts, init, shutdown } = buildRepository(env);
  const imageStore = buildImageStore(env);
  const socialPoster = buildSocialPoster(env);
  const mapRenderer = buildMapRenderer(env);

  const processor = new ProcessReportUseCase({
    repository,
    mapRenderer,
    socialPoster,
    config,
    includeMapLinksInPosts: readXPostIncludeMapLinks(env),
  });

  const submit = new SubmitReportUseCase({
    repository,
    heatCounts,
    imageStore,
    clock: new SystemClock(),
    idGenerator: new RandomIdGenerator(),
    processor,
    country,
  });

  const listReports = new ListReportsUseCase(repository);
  const getHeatMap = new GetHeatMapUseCase(heatCounts);
  const contactRepo = buildContactRepository(env);
  const submitContact = new SubmitContactUseCase({
    repository: contactRepo.repository,
    clock: new SystemClock(),
    idGenerator: new RandomIdGenerator(),
  });
  const authenticator = new ApiKeyAuthenticator(parseApiTokens(env.API_TOKENS));
  const app = createHttpApp({
    submit,
    listReports,
    getHeatMap,
    submitContact,
    authenticator,
    healthCheck: buildHealthCheck(env),
  });

  const baseInit = init;
  const initAll = async () => {
    await baseInit();
    await contactRepo.init();
  };

  return { app, repository, init: initAll, shutdown };
}

function buildHealthCheck(env: Env): (() => Promise<Record<string, string>>) | undefined {
  const backend = env.REPORT_BACKEND ?? (env.DATABASE_URL ? "postgres" : "memory");
  if (backend !== "postgres" || !env.DATABASE_URL) return undefined;
  return async () => {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    try {
      await pool.query("SELECT 1");
      return { database: "ok", reportBackend: "postgres" };
    } finally {
      await pool.end();
    }
  };
}

async function backfillHeatIfNeeded(
  pool: pg.Pool,
  heatCounts: PostgresHeatCountRepository,
): Promise<void> {
  const { backfillReportRegions } = await import(
    "../infrastructure/repositories/postgresHeatCountRepository.js"
  );
  const updated = await backfillReportRegions(pool);
  if (updated > 0) {
    logger.startup("backfilled report region codes", { count: updated });
  }
  const { rows } = await pool.query<{ heat: string; reports: string }>(
    `SELECT
       (SELECT COUNT(*)::text FROM report_area_rollups) AS heat,
       (SELECT COUNT(*)::text FROM reports WHERE is_correlated = FALSE) AS reports`,
  );
  const heat = Number(rows[0]?.heat ?? 0);
  const reports = Number(rows[0]?.reports ?? 0);
  if (heat === 0 && reports > 0) {
    const n = await heatCounts.rebuildFromReports();
    logger.heat("rebuilt heat counts from reports", { rowCount: n });
  }
}

function buildRepository(env: Env): {
  repository: ReportRepository;
  heatCounts: HeatCountRepository;
  init(): Promise<void>;
  shutdown(): Promise<void>;
} {
  const backend = env.REPORT_BACKEND ?? (env.DATABASE_URL ? "postgres" : "memory");

  if (backend === "postgres") {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    const heatCounts = new PostgresHeatCountRepository(pool);
    return {
      repository: new PostgresReportRepository(pool),
      heatCounts,
      init: async () => {
        await ensureSchema(pool);
        const seed = env.SEED_IF_EMPTY === "1" || env.SEED_IF_EMPTY === "true";
        if (seed && isProductionEnvironment()) {
          logger.startup("skipped sample seed in production");
        } else if (seed) {
          const n = await seedReportsIfEmpty(pool);
          if (n > 0) {
            logger.startup("seeded sample reports", { count: n });
            await heatCounts.rebuildFromReports();
          }
        }
        await backfillHeatIfNeeded(pool, heatCounts);
      },
      shutdown: () => pool.end(),
    };
  }

  // DynamoDB is available as a drop-in (see DynamoReportRepository); it requires
  // AWS SDK client construction and is selected only when explicitly configured.
  const repository = new InMemoryReportRepository();
  const heatCounts = new InMemoryHeatCountRepository();
  return { repository, heatCounts, init: async () => {}, shutdown: async () => {} };
}

function buildImageStore(_env: Env): ImageStore {
  // S3ImageStore is available; default to in-memory to avoid external calls.
  return new InMemoryImageStore();
}

function buildMapRenderer(env: Env): MapRenderer {
  if (env.STATIC_MAP_URL) return new StaticMapRenderer(env.STATIC_MAP_URL);
  const backend = (env.MAP_RENDERER ?? "osm").toLowerCase();
  if (backend === "fake" || backend === "memory") return new FakeMapRenderer();
  return new OsmStaticMapRenderer();
}

function buildContactRepository(env: Env): {
  repository: InMemoryContactMessageRepository | PostgresContactMessageRepository;
  init(): Promise<void>;
} {
  const backend = env.REPORT_BACKEND ?? (env.DATABASE_URL ? "postgres" : "memory");
  if (backend === "postgres" && env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    return {
      repository: new PostgresContactMessageRepository(pool),
      init: () => ensureContactSchema(pool),
    };
  }
  return { repository: new InMemoryContactMessageRepository(), init: async () => {} };
}
