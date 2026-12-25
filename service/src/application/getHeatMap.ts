import type { Report } from "../domain/report.js";
import type { HeatCountQuery, HeatCountRepository, HeatLayer } from "./heatCounts.js";
import { logger } from "../infrastructure/logging/logger.js";

const LAYERS: HeatLayer[] = ["macro", "prefecture", "municipality"];

function regionsForReport(report: Report): { layer: HeatLayer; regionId: string }[] {
  const cells: { layer: HeatLayer; regionId: string }[] = [];
  if (report.macroRegionCode) {
    cells.push({ layer: "macro", regionId: report.macroRegionCode });
  }
  if (report.prefectureCode) {
    cells.push({ layer: "prefecture", regionId: report.prefectureCode });
  }
  if (report.municipalityLgCode) {
    cells.push({ layer: "municipality", regionId: report.municipalityLgCode });
  }
  return cells;
}

export async function incrementHeatForReport(
  repo: HeatCountRepository,
  report: Report,
): Promise<void> {
  if (report.isCorrelated) return;
  for (const { layer, regionId } of regionsForReport(report)) {
    const count = await repo.increment(layer, regionId, report.issueType, 1, report.observedAt);
    logger.heat("count incremented", {
      reportId: report.id,
      layer,
      regionId,
      issueType: report.issueType,
      count,
    });
  }
}

export class GetHeatMapUseCase {
  constructor(private readonly heatCounts: HeatCountRepository) {}

  async execute(query: HeatCountQuery) {
    return this.heatCounts.list(query);
  }
}

export { LAYERS };
