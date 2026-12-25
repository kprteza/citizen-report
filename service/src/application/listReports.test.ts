import { test } from "node:test";
import assert from "node:assert/strict";
import { ListReportsUseCase } from "./listReports.js";
import { InMemoryReportRepository } from "../infrastructure/repositories/inMemoryReportRepository.js";
import type { Report } from "../domain/report.js";

function report(partial: Partial<Report> & Pick<Report, "id" | "observedAt">): Report {
  return {
    deviceId: "d",
    issueType: "accident",
    latitude: 35.788,
    longitude: 139.276,
    note: null,
    photoKey: null,
    createdAt: partial.observedAt,
    country: "JP",
    isCorrelated: false,
    ...partial,
  };
}

test("All time list for a viewport is a strict superset of the 30-day list", async () => {
  const repo = new InMemoryReportRepository();
  const now = Date.parse("2026-12-25T00:00:00.000Z");
  const days = (n: number) => new Date(now - n * 86400000).toISOString();
  await repo.save(report({ id: "recent-warn", observedAt: days(2) }));
  await repo.save(report({ id: "recent-bear", observedAt: days(10), latitude: 35.7881 }));
  await repo.save(report({ id: "recent-bike", observedAt: days(20), longitude: 139.2762 }));
  await repo.save(report({ id: "old-extra", observedAt: days(80), latitude: 35.7879 }));
  const useCase = new ListReportsUseCase(repo);
  const box = { minLat: 35.78, maxLat: 35.80, minLng: 139.26, maxLng: 139.29 };
  const thirty = await useCase.execute({
    box,
    observedSince: new Date(now - 30 * 86400000),
    limit: 5000,
  });
  const all = await useCase.execute({ box, limit: 5000 });
  const thirtyIds = thirty.map((r) => r.id);
  const allIds = new Set(all.map((r) => r.id));
  assert.ok(thirtyIds.includes("recent-warn"));
  assert.ok(thirtyIds.includes("recent-bear"));
  assert.ok(thirtyIds.includes("recent-bike"));
  assert.equal(thirtyIds.includes("old-extra"), false);
  for (const id of thirtyIds) assert.ok(allIds.has(id), `${id} missing from All time`);
  assert.ok(allIds.has("old-extra"));
});
