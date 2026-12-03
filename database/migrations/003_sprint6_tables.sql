-- AtmoGuard Sprint 6 Optional Feature Tables Migration
-- Adds tables for Citizen Reports (FR13), Family Mode (FR14), and Clean Air Shelters (FR15).

-- 1. Citizen Reports (FR13)
CREATE TABLE IF NOT EXISTS citizen_reports (
  report_id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  geom GEOGRAPHY(POINT, 4326) NOT NULL,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  photo_blob TEXT NOT NULL,
  smell TEXT CHECK (smell IN ('none', 'smoke', 'chemical')),
  visibility TEXT CHECK (visibility IN ('clear', 'hazy', 'dense')),
  ai_haze_score INTEGER CHECK (ai_haze_score BETWEEN 0 AND 4),
  status TEXT NOT NULL DEFAULT 'needs_review' CHECK (status IN ('verified', 'needs_review', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_citizen_reports_geom
  ON citizen_reports USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_citizen_reports_status_time
  ON citizen_reports (status, reported_at DESC);

-- 2. Family Links (FR14)
CREATE TABLE IF NOT EXISTS family_links (
  link_id BIGSERIAL PRIMARY KEY,
  caregiver_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  member_name TEXT NOT NULL,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE RESTRICT,
  sensitivity TEXT NOT NULL DEFAULT 'elderly',
  threshold INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_family_links_caregiver
  ON family_links (caregiver_id);

-- 3. Clean Air Places / Shelters (FR15)
CREATE TABLE IF NOT EXISTS clean_air_places (
  place_id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  geom GEOGRAPHY(POINT, 4326) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('library', 'clinic', 'shelter', 'mall', 'public_building')),
  hours TEXT,
  verified_by BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
  active_during_haze BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clean_air_places_geom
  ON clean_air_places USING GIST (geom);

-- Seed sample clean air places (idempotent by name)
INSERT INTO clean_air_places (name, geom, type, hours, active_during_haze)
SELECT 'Perpustakaan Daerah Palangkaraya', ST_SetSRID(ST_MakePoint(113.9165, -2.2089), 4326)::geography, 'library', '08:00-16:00 WIB', TRUE
WHERE NOT EXISTS (SELECT 1 FROM clean_air_places WHERE name = 'Perpustakaan Daerah Palangkaraya');

INSERT INTO clean_air_places (name, geom, type, hours, active_during_haze)
SELECT 'Puskesmas Pahandut', ST_SetSRID(ST_MakePoint(113.9212, -2.2121), 4326)::geography, 'clinic', '24 Jam', TRUE
WHERE NOT EXISTS (SELECT 1 FROM clean_air_places WHERE name = 'Puskesmas Pahandut');
