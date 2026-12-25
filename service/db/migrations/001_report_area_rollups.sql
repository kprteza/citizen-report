-- Area rollups: all-time + daily buckets for region / prefecture / municipality.
-- Per-issue_type rows; "All types" is SUM across the seven issue types.
-- Idempotent: CREATE IF NOT EXISTS, backfill only when the all-time table is empty.

CREATE TABLE IF NOT EXISTS report_area_rollups (
  layer      TEXT NOT NULL,
  area_code  TEXT NOT NULL,
  issue_type TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (layer, area_code, issue_type)
);

CREATE INDEX IF NOT EXISTS idx_area_rollups_layer_area
  ON report_area_rollups (layer, area_code);

CREATE TABLE IF NOT EXISTS report_area_daily_rollups (
  layer      TEXT NOT NULL,
  area_code  TEXT NOT NULL,
  issue_type TEXT NOT NULL,
  day        DATE NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (layer, area_code, issue_type, day)
);

CREATE INDEX IF NOT EXISTS idx_area_daily_rollups_layer_day
  ON report_area_daily_rollups (layer, day);

CREATE INDEX IF NOT EXISTS idx_area_daily_rollups_layer_area
  ON report_area_daily_rollups (layer, area_code);

-- Partial-day exactness for 24h / 7d / 30d (indexed timestamp slice).
CREATE INDEX IF NOT EXISTS idx_reports_observed_unique
  ON reports (observed_at)
  WHERE is_correlated = FALSE;

CREATE INDEX IF NOT EXISTS idx_reports_type_observed_unique
  ON reports (issue_type, observed_at)
  WHERE is_correlated = FALSE;

INSERT INTO report_area_rollups (layer, area_code, issue_type, count)
SELECT layer, area_code, issue_type, cnt
FROM (
  SELECT 'macro'::text AS layer, macro_region_code AS area_code, issue_type, COUNT(*)::int AS cnt
    FROM reports
   WHERE is_correlated = FALSE AND macro_region_code IS NOT NULL
   GROUP BY macro_region_code, issue_type
  UNION ALL
  SELECT 'prefecture', prefecture_code, issue_type, COUNT(*)::int
    FROM reports
   WHERE is_correlated = FALSE AND prefecture_code IS NOT NULL
   GROUP BY prefecture_code, issue_type
  UNION ALL
  SELECT 'municipality', municipality_lg_code, issue_type, COUNT(*)::int
    FROM reports
   WHERE is_correlated = FALSE AND municipality_lg_code IS NOT NULL
   GROUP BY municipality_lg_code, issue_type
) src
WHERE NOT EXISTS (SELECT 1 FROM report_area_rollups);

INSERT INTO report_area_daily_rollups (layer, area_code, issue_type, day, count)
SELECT layer, area_code, issue_type, day, cnt
FROM (
  SELECT 'macro'::text AS layer,
         macro_region_code AS area_code,
         issue_type,
         (observed_at AT TIME ZONE 'UTC')::date AS day,
         COUNT(*)::int AS cnt
    FROM reports
   WHERE is_correlated = FALSE AND macro_region_code IS NOT NULL
   GROUP BY macro_region_code, issue_type, (observed_at AT TIME ZONE 'UTC')::date
  UNION ALL
  SELECT 'prefecture',
         prefecture_code,
         issue_type,
         (observed_at AT TIME ZONE 'UTC')::date,
         COUNT(*)::int
    FROM reports
   WHERE is_correlated = FALSE AND prefecture_code IS NOT NULL
   GROUP BY prefecture_code, issue_type, (observed_at AT TIME ZONE 'UTC')::date
  UNION ALL
  SELECT 'municipality',
         municipality_lg_code,
         issue_type,
         (observed_at AT TIME ZONE 'UTC')::date,
         COUNT(*)::int
    FROM reports
   WHERE is_correlated = FALSE AND municipality_lg_code IS NOT NULL
   GROUP BY municipality_lg_code, issue_type, (observed_at AT TIME ZONE 'UTC')::date
) src
WHERE NOT EXISTS (SELECT 1 FROM report_area_daily_rollups);

DROP TABLE IF EXISTS report_heat_counts;
