import type { IssueType } from "../../domain/issueType.js";
import type {
  HeatCountCell,
  HeatCountQuery,
  HeatCountRepository,
  HeatLayer,
} from "../../application/heatCounts.js";

function key(layer: HeatLayer, regionId: string, issueType: IssueType): string {
  return `${layer}:${regionId}:${issueType}`;
}

export class InMemoryHeatCountRepository implements HeatCountRepository {
  private readonly counts = new Map<string, number>();

  async increment(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
  ): Promise<number> {
    const k = key(layer, regionId, issueType);
    const count = (this.counts.get(k) ?? 0) + delta;
    this.counts.set(k, count);
    return count;
  }

  async decrement(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
  ): Promise<number> {
    const k = key(layer, regionId, issueType);
    const count = Math.max(0, (this.counts.get(k) ?? 0) - delta);
    this.counts.set(k, count);
    return count;
  }

  async list(query: HeatCountQuery): Promise<HeatCountCell[]> {
    const byRegion = new Map<string, number>();
    for (const [k, count] of this.counts) {
      const [layer, regionId, issueType] = k.split(":");
      if (layer !== query.layer) continue;
      if (query.issueType && issueType !== query.issueType) continue;
      byRegion.set(regionId, (byRegion.get(regionId) ?? 0) + count);
    }
    return [...byRegion.entries()].map(([regionId, c]) => ({ regionId, count: c }));
  }

  async rebuildFromReports(): Promise<number> {
    return this.counts.size;
  }
}
