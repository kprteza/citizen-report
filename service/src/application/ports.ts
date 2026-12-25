import type { GeoPoint } from "../domain/geo.js";
import type { IssueType } from "../domain/issueType.js";
import type { Report } from "../domain/report.js";

/**
 * Query for prior reports that could correlate with, or duplicate, a new report.
 * Implementations return a superset (same issue type, roughly within the area and
 * time window); precise geo/time filtering is done by pure domain functions so it
 * stays identical across storage backends.
 */
export interface CandidateQuery {
  issueType: IssueType;
  center: GeoPoint;
  radiusKm: number;
  since: Date;
}

/** Bounding box in degrees for map/read queries. */
export interface BoundingBoxQuery {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/** Filters for listing reports (e.g. for the dashboard map). */
export interface ListReportsQuery {
  issueType?: IssueType;
  box?: BoundingBoxQuery;
  since?: Date;
  /** Keep reports whose observedAt is at or after this instant. */
  observedSince?: Date;
  limit?: number;
}

/** Persistence port. RDS/Postgres today; DynamoDB or others can be swapped in. */
export interface ReportRepository {
  /**
   * When true, `save` / `markCorrelated` already bump area rollups in the same
   * database transaction. Submit must not increment heat a second time.
   */
  readonly maintainsHeatRollups?: boolean;
  save(report: Report): Promise<void>;
  findCandidates(query: CandidateQuery): Promise<Report[]>;
  getById(id: string): Promise<Report | null>;
  list(query: ListReportsQuery): Promise<Report[]>;
  /** Marks `id` as a correlated follow-on (not a unique issue). */
  markCorrelated(id: string): Promise<void>;
  recordSocialPost(
    id: string,
    post: { postId: string; postUrl: string; followUp?: boolean },
  ): Promise<void>;
  /** Oldest report in area that started a social thread. */
  findSocialThreadOrigin(query: CandidateQuery): Promise<Report | null>;
}

export interface StoredImage {
  key: string;
  url: string;
}

/** Binary blob storage port (e.g. S3). */
export interface ImageStore {
  put(data: Buffer, contentType: string): Promise<StoredImage>;
  urlFor(key: string): string;
}

export interface RenderedImage {
  data: Buffer;
  contentType: string;
  /** A shareable URL for the rendered map, when the renderer produces one. */
  url?: string;
}

export interface MapRenderRequest {
  /** Markers to place on the map. */
  points: GeoPoint[];
  /** When true, draw a path connecting the points in order. */
  drawPath?: boolean;
  /** Optional dense polyline (e.g. OSRM road geometry) for path drawing. */
  routePoints?: GeoPoint[];
}

/** Renders a static map image (markers and optional route path). */
export interface MapRenderer {
  render(request: MapRenderRequest): Promise<RenderedImage>;
}

export interface SocialPost {
  text: string;
  image?: RenderedImage;
  /** When set, posts as a reply (thread) instead of a new top-level tweet. */
  replyToPostId?: string;
}

export interface SocialPostResult {
  id: string;
  url: string;
}

/** Posts to a social network (X/Twitter). Fakeable and swappable. */
export interface SocialPoster {
  post(post: SocialPost): Promise<SocialPostResult>;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

export interface AuthPrincipal {
  clientId: string;
}

/** Verifies an inbound credential (e.g. bearer token). */
export interface Authenticator {
  verify(token: string | undefined): Promise<AuthPrincipal | null>;
}
