-- Schema for the Citizen Report service (RDS / PostgreSQL).
CREATE TABLE IF NOT EXISTS reports (
  id          TEXT PRIMARY KEY,
  device_id   TEXT NOT NULL,
  issue_type  TEXT NOT NULL,
  latitude    DOUBLE PRECISION NOT NULL,
  longitude   DOUBLE PRECISION NOT NULL,
  note        TEXT,
  photo_key   TEXT,
  observed_at TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL,
  country     TEXT NOT NULL,
  is_correlated BOOLEAN NOT NULL DEFAULT FALSE,
  macro_region_code TEXT,
  prefecture_code TEXT,
  municipality_lg_code TEXT
);

-- Migrate databases created before region columns were added.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS macro_region_code TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS prefecture_code TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS municipality_lg_code TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS social_post_id TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS social_post_url TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS social_follow_up_posted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS is_seed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_reports_is_seed ON reports (id) WHERE is_seed = TRUE;

CREATE INDEX IF NOT EXISTS idx_reports_type_created ON reports (issue_type, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_location ON reports (latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_reports_prefecture ON reports (prefecture_code) WHERE is_correlated = FALSE;
CREATE INDEX IF NOT EXISTS idx_reports_municipality ON reports (municipality_lg_code) WHERE is_correlated = FALSE;
CREATE INDEX IF NOT EXISTS idx_reports_observed_unique ON reports (observed_at) WHERE is_correlated = FALSE;
CREATE INDEX IF NOT EXISTS idx_reports_type_observed_unique ON reports (issue_type, observed_at) WHERE is_correlated = FALSE;

-- All-time unique-issue counts per area and issue type (heat map first load).
CREATE TABLE IF NOT EXISTS report_area_rollups (
  layer      TEXT NOT NULL,
  area_code  TEXT NOT NULL,
  issue_type TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (layer, area_code, issue_type)
);

CREATE INDEX IF NOT EXISTS idx_area_rollups_layer_area ON report_area_rollups (layer, area_code);

-- Daily buckets (UTC observed_at date) for 7d / 30d windows.
CREATE TABLE IF NOT EXISTS report_area_daily_rollups (
  layer      TEXT NOT NULL,
  area_code  TEXT NOT NULL,
  issue_type TEXT NOT NULL,
  day        DATE NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (layer, area_code, issue_type, day)
);

CREATE INDEX IF NOT EXISTS idx_area_daily_rollups_layer_day ON report_area_daily_rollups (layer, day);
CREATE INDEX IF NOT EXISTS idx_area_daily_rollups_layer_area ON report_area_daily_rollups (layer, area_code);

-- Replaced by report_area_rollups (all-time) + report_area_daily_rollups.
DROP TABLE IF EXISTS report_heat_counts;

CREATE TABLE IF NOT EXISTS contact_messages (
  id          TEXT PRIMARY KEY,
  device_id   TEXT,
  name        TEXT,
  subject     TEXT NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages (created_at DESC);
