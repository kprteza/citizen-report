import { buildContainer } from "./composition/container.js";
import { dashboardDistConfigured } from "./interfaces/http/dashboardWeb.js";
import { logger } from "./infrastructure/logging/logger.js";

const PORT = Number(process.env.SERVICE_PORT ?? 4000);
const PUBLIC_API_URL =
  process.env.PUBLIC_API_URL ?? "https://api.citizen-report-japan.com";

async function main() {
  const container = buildContainer(process.env);
  await container.init();

  const backend =
    process.env.REPORT_BACKEND ?? (process.env.DATABASE_URL ? "postgres" : "memory");

  const server = container.app.listen(PORT, () => {
    const dashboardReady = dashboardDistConfigured();
    logger.startup("listening", {
      port: PORT,
      localUrl: `http://localhost:${PORT}`,
      publicUrl: PUBLIC_API_URL,
      reportBackend: backend,
      healthPath: "/health",
      apiHealthPath: "/api/v1/health",
      dashboardPath: dashboardReady
        ? "/dashboard/"
        : "unavailable (build: cd mobile && npm run build:dashboard-web)",
    });
  });

  const stop = async () => {
    logger.startup("shutting down");
    server.close();
    await container.shutdown();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  logger.startup("failed to start", {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
