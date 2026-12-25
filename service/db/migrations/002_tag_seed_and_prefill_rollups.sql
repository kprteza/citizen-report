-- Tag dummy/seed reports so they can be cleared later without touching
-- citizen-submitted rows. Prefill area rollups from every unique report,
-- including those dummy rows, when the all-time table is still empty.

ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_seed BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE reports
   SET is_seed = TRUE
 WHERE is_seed = FALSE
   AND (
         id LIKE 'seed-map-%'
      OR device_id = 'seed-map'
      OR device_id LIKE 'seed-device-%'
   );

CREATE INDEX IF NOT EXISTS idx_reports_is_seed
  ON reports (id)
  WHERE is_seed = TRUE;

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
