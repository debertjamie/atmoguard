-- AtmoGuard Initial & Contract v1 Schema Migration
-- Compatible with local PostGIS (docker-compose) and Supabase PostgreSQL

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Locations
CREATE TABLE IF NOT EXISTS locations (
  location_id BIGSERIAL PRIMARY KEY,
  nama_kota TEXT NOT NULL,
  provinsi TEXT NOT NULL,
  slug TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS geom GEOGRAPHY(POINT, 4326),
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'locations_slug_key'
  ) THEN
    ALTER TABLE locations ADD CONSTRAINT locations_slug_key UNIQUE (slug);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_locations_nama_kota_trgm
  ON locations USING GIN (nama_kota gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_locations_geom
  ON locations USING GIST (geom);

-- 2. Air Quality Measurements
CREATE TABLE IF NOT EXISTS air_quality_data (
  data_id BIGSERIAL PRIMARY KEY,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE,
  aqi_value INTEGER NOT NULL,
  ispu INTEGER,
  pm25 REAL,
  pm10 REAL,
  o3 REAL,
  no2 REAL,
  so2 REAL,
  co REAL,
  co2 REAL,
  source TEXT NOT NULL DEFAULT 'open-meteo',
  "timestamp" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE air_quality_data
  ADD COLUMN IF NOT EXISTS ispu INTEGER,
  ADD COLUMN IF NOT EXISTS no2 REAL,
  ADD COLUMN IF NOT EXISTS so2 REAL,
  ADD COLUMN IF NOT EXISTS co REAL,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'open-meteo';

CREATE INDEX IF NOT EXISTS idx_air_quality_location_ts
  ON air_quality_data (location_id, "timestamp" DESC);

-- 3. Users (authenticated via Clerk; clerk_user_id is the primary external identity)
CREATE TABLE IF NOT EXISTS users (
  user_id BIGSERIAL PRIMARY KEY,
  clerk_user_id TEXT NOT NULL,
  nama TEXT NOT NULL DEFAULT 'AtmoGuard User',
  email TEXT NOT NULL DEFAULT '',
  conditions TEXT[] NOT NULL DEFAULT ARRAY['none']::TEXT[],
  alert_threshold TEXT NOT NULL DEFAULT 'sensitive',
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS clerk_user_id TEXT,
  ADD COLUMN IF NOT EXISTS nama TEXT NOT NULL DEFAULT 'AtmoGuard User',
  ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS conditions TEXT[] NOT NULL DEFAULT ARRAY['none']::TEXT[],
  ADD COLUMN IF NOT EXISTS alert_threshold TEXT NOT NULL DEFAULT 'sensitive',
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'password_hash'
  ) THEN
    ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_clerk_user_id_key'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_clerk_user_id_key UNIQUE (clerk_user_id);
  END IF;
END $$;

-- 4. Favorite Locations
CREATE TABLE IF NOT EXISTS favorite_locations (
  fav_id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_favorite_locations_user_loc
  ON favorite_locations (user_id, location_id);

-- 5. Health Recommendations
CREATE TABLE IF NOT EXISTS health_recommendations (
  rec_id SERIAL PRIMARY KEY,
  aqi_category TEXT NOT NULL,
  aqi_min INTEGER NOT NULL,
  aqi_max INTEGER NOT NULL,
  saran_aktivitas TEXT,
  saran_masker TEXT
);

-- 6. Forecasts (24h predictions)
CREATE TABLE IF NOT EXISTS forecasts (
  forecast_id BIGSERIAL PRIMARY KEY,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  target_at TIMESTAMPTZ NOT NULL,
  aqi_pred INTEGER NOT NULL,
  pm25_pred REAL,
  category TEXT NOT NULL,
  model_version TEXT NOT NULL DEFAULT 'cams'
);

CREATE INDEX IF NOT EXISTS idx_forecasts_location_target
  ON forecasts (location_id, target_at ASC);

-- Seed initial target cities (idempotent)
INSERT INTO locations (nama_kota, provinsi, slug, latitude, longitude, geom)
VALUES
  ('Yogyakarta', 'DI Yogyakarta', 'yogyakarta', -7.7956, 110.3695, ST_SetSRID(ST_MakePoint(110.3695, -7.7956), 4326)::geography),
  ('Palangkaraya', 'Kalimantan Tengah', 'palangkaraya', -2.2136, 113.9108, ST_SetSRID(ST_MakePoint(113.9108, -2.2136), 4326)::geography),
  ('Pekanbaru', 'Riau', 'pekanbaru', 0.5071, 101.4478, ST_SetSRID(ST_MakePoint(101.4478, 0.5071), 4326)::geography)
ON CONFLICT (slug) DO NOTHING;
