import type { IssueType } from "../../domain/issueType.js";
import type {
  HeatCountCell,
  HeatCountQuery,
  HeatCountRepository,
  HeatLayer,
} from "../../application/heatCounts.js";

interface HeatEvent {
  layer: HeatLayer;
  regionId: string;
  issueType: IssueType;
  observedAtMs: number;
  delta: number;
}

function key(layer: HeatLayer, regionId: string, issueType: IssueType): string {
  return `${layer}:${regionId}:${issueType}`;
}

export class InMemoryHeatCountRepository implements HeatCountRepository {
  private readonly events: HeatEvent[] = [];
  private readonly totals = new Map<string, number>();

  async increment(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
    observedAt?: Date | string,
  ): Promise<number> {
    const observedAtMs = observedAt ? new Date(observedAt).getTime() : Date.now();
    this.events.push({ layer, regionId, issueType, observedAtMs, delta });
    const k = key(layer, regionId, issueType);
    const count = Math.max(0, (this.totals.get(k) ?? 0) + delta);
    this.totals.set(k, count);
    return count;
  }

  async decrement(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta = 1,
    observedAt?: Date | string,
  ): Promise<number> {
    return this.increment(layer, regionId, issueType, -Math.abs(delta), observedAt);
  }

  async list(query: HeatCountQuery): Promise<HeatCountCell[]> {
    const byRegion = new Map<string, number>();
    const sinceMs = query.since?.getTime();
    for (const event of this.events) {
      if (event.layer !== query.layer) continue;
      if (query.issueType && event.issueType !== query.issueType) continue;
      if (sinceMs !== undefined && event.observedAtMs < sinceMs) continue;
      byRegion.set(event.regionId, (byRegion.get(event.regionId) ?? 0) + event.delta);
    }
    return [...byRegion.entries()]
      .filter(([, count]) => count > 0)
      .map(([regionId, count]) => ({ regionId, count }));
  }

  async rebuildFromReports(): Promise<number> {
    return this.totals.size;
  }
}
