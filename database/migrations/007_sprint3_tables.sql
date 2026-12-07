-- AtmoGuard Sprint 3–4 Feature Tables Migration
-- Adds tables for Haze ETA (FR7), Symptom Check-in & Personal Threshold (FR8),
-- and School Mode (FR10).
--
-- These tables already exist on staging (created before this file was numbered 007).
-- Every statement is idempotent, so running this file again only adds what is missing,
-- such as the RLS lines at the end. CREATE TABLE IF NOT EXISTS does not change
-- columns of a table that already exists.

-- 1. Fire Hotspots (FR7 - NASA FIRMS)
CREATE TABLE IF NOT EXISTS fire_hotspots (
  hotspot_id BIGSERIAL PRIMARY KEY,
  detected_at TIMESTAMPTZ NOT NULL,
  geom GEOGRAPHY(POINT, 4326) NOT NULL,
  frp REAL,
  confidence TEXT,
  satellite TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fire_hotspots_geom
  ON fire_hotspots USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_fire_hotspots_detected_at
  ON fire_hotspots (detected_at DESC);

-- 2. Haze Events (FR7)
CREATE TABLE IF NOT EXISTS haze_events (
  event_id BIGSERIAL PRIMARY KEY,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE,
  hotspot_cluster GEOGRAPHY(POINT, 4326) NOT NULL,
  eta_at TIMESTAMPTZ NOT NULL,
  expected_pm25 REAL NOT NULL,
  confidence TEXT NOT NULL CHECK (confidence IN ('low', 'medium', 'high')),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_haze_events_location_eta
  ON haze_events (location_id, eta_at ASC);

-- 3. Symptom Check-ins (FR8)
CREATE TABLE IF NOT EXISTS symptom_checkins (
  checkin_id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  symptoms TEXT[] NOT NULL,
  inhaler_used BOOLEAN NOT NULL DEFAULT FALSE,
  exposure_pm25_24h REAL,
  idempotency_key TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_symptom_checkins_idempotency
  ON symptom_checkins (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_symptom_checkins_user_checked
  ON symptom_checkins (user_id, checked_at DESC);

-- 4. Personal Thresholds (FR8)
CREATE TABLE IF NOT EXISTS personal_thresholds (
  user_id BIGINT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  pm25_threshold REAL NOT NULL DEFAULT 35.4,
  n_samples INTEGER NOT NULL DEFAULT 0,
  model_version TEXT NOT NULL DEFAULT 'default',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Organizations / Schools (FR10)
CREATE TABLE IF NOT EXISTS organizations (
  organization_id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'school',
  name TEXT NOT NULL,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE RESTRICT,
  npsn TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Organization Members (FR10)
CREATE TABLE IF NOT EXISTS org_members (
  organization_id BIGINT NOT NULL REFERENCES organizations(organization_id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'school_admin',
  PRIMARY KEY (organization_id, user_id)
);

-- 7. Broadcast Contacts (FR10)
-- Not used yet: alerts go out via Web Push. wa_number is stored as plain text,
-- so encrypt it in the app before this table holds real numbers (UU PDP).
CREATE TABLE IF NOT EXISTS broadcast_contacts (
  contact_id BIGSERIAL PRIMARY KEY,
  organization_id BIGINT NOT NULL REFERENCES organizations(organization_id) ON DELETE CASCADE,
  wa_number TEXT NOT NULL,
  phone_hash TEXT NOT NULL,
  opted_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  opted_out_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_broadcast_contacts_org_hash
  ON broadcast_contacts (organization_id, phone_hash);

-- 8. School Daily Status (FR10)
CREATE TABLE IF NOT EXISTS school_status (
  status_id BIGSERIAL PRIMARY KEY,
  organization_id BIGINT NOT NULL REFERENCES organizations(organization_id) ON DELETE CASCADE,
  for_date DATE NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('pagi', 'siang')),
  status TEXT NOT NULL CHECK (status IN ('boleh', 'batasi', 'pindah_ke_dalam')),
  reason TEXT NOT NULL,
  aqi INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_school_status_org_date_slot
  ON school_status (organization_id, for_date, slot);

-- Row Level Security: the backend uses the service role key, which bypasses RLS.
-- With no policies, anon and authenticated clients cannot read or write these tables.
ALTER TABLE fire_hotspots ENABLE ROW LEVEL SECURITY;
ALTER TABLE haze_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE symptom_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_thresholds ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcast_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_status ENABLE ROW LEVEL SECURITY;
