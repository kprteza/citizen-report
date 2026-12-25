import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response, NextFunction } from "express";
import express from "express";

export function dashboardDistConfigured(): boolean {
  const dir = process.env.DASHBOARD_DIST_DIR;
  if (!dir?.trim()) return false;
  return fs.existsSync(path.join(path.resolve(dir), "index.html"));
}

function sendDashboardIndex(res: Response, indexFile: string): void {
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(indexFile);
}

/**
 * Serves the dashboard-only Expo web export at `/dashboard` (not the full mobile app).
 * Build: `cd mobile && npm run build:dashboard-web`
 */
export function mountDashboardWeb(app: Express): boolean {
  const dir = process.env.DASHBOARD_DIST_DIR;
  if (!dir?.trim()) return false;
  const root = path.resolve(dir);

  function indexFile(): string | null {
    const file = path.join(root, "index.html");
    return fs.existsSync(file) ? file : null;
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const index = indexFile();
    if (!index) return next();
    if (req.path === "/dashboard") {
      res.redirect(302, "/dashboard/");
      return;
    }
    if (req.path === "/dashboard/") {
      sendDashboardIndex(res, index);
      return;
    }
    next();
  });

  app.get("/dashboard/japan.topo.json", (_req, res, next) => {
    const file = path.join(root, "japan.topo.json");
    if (!fs.existsSync(file)) return next();
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.type("application/json");
    res.sendFile(file);
  });

  for (const sub of ["_expo", "assets"] as const) {
    const subDir = path.join(root, sub);
    app.use(`/dashboard/${sub}`, (req, res, next) => {
      if (!fs.existsSync(subDir)) return next();
      express.static(subDir, { maxAge: "10m", redirect: false })(req, res, next);
    });
  }

  return true;
}
