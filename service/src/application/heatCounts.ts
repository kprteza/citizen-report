import type { IssueType } from "../domain/issueType.js";

/** Heat-map aggregation layer (matches mobile map tiers). */
export type HeatLayer = "macro" | "prefecture" | "municipality";

export interface HeatCountCell {
  regionId: string;
  count: number;
}

export interface HeatCountQuery {
  layer: HeatLayer;
  issueType?: IssueType;
  /** minLng, minLat, maxLng, maxLat — optional viewport filter */
  bbox?: [number, number, number, number];
  /** When set, count reports by observed_at instead of the all-time aggregate. */
  since?: Date;
}

export interface HeatCountRepository {
  increment(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta?: number,
    observedAt?: Date | string,
  ): Promise<number>;
  decrement(
    layer: HeatLayer,
    regionId: string,
    issueType: IssueType,
    delta?: number,
    observedAt?: Date | string,
  ): Promise<number>;
  list(query: HeatCountQuery): Promise<HeatCountCell[]>;
  rebuildFromReports(): Promise<number>;
}
