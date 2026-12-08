-- Menyesuaikan tabel laporan asap (FR13) dan tempat udara bersih (FR15) dari migrasi 003
-- dengan kontrak di packages/shared/src/schemas.ts. Laporan dibuat tanpa foto dulu.
-- Lintang dan bujur disimpan sebagai angka biasa supaya bisa dibaca langsung lewat supabase-js.
-- shortcut: jarak dihitung di backend dari semua baris, pindah ke PostGIS (ST_DWithin) bila datanya sudah ribuan.

-- 1. citizen_reports dibuat ulang. Belum pernah ada endpoint yang menulis ke sini,
--    tapi untuk berjaga-jaga migrasi berhenti bila tabelnya sudah berisi.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM citizen_reports) THEN
    RAISE EXCEPTION 'citizen_reports sudah berisi data, migrasi 004 dihentikan';
  END IF;
END $$;

DROP TABLE citizen_reports;

CREATE TABLE citizen_reports (
  report_id BIGSERIAL PRIMARY KEY,
  clerk_user_id TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  haze TEXT NOT NULL CHECK (haze IN ('light', 'moderate', 'thick')),
  visibility TEXT NOT NULL CHECK (visibility IN ('normal', 'reduced', 'very_low')),
  burning_smell BOOLEAN NOT NULL,
  note TEXT CHECK (char_length(note) <= 280),
  -- Mencegah laporan ganda saat pengguna menekan kirim lagi.
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  UNIQUE (clerk_user_id, idempotency_key)
);

CREATE INDEX idx_citizen_reports_status_time
  ON citizen_reports (status, reported_at DESC);

-- 2. clean_air_places: kolom lintang dan bujur diisi dari geom, lalu geom dibuang.
ALTER TABLE clean_air_places
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS lon DOUBLE PRECISION;

UPDATE clean_air_places
SET lat = ST_Y(geom::geometry), lon = ST_X(geom::geometry)
WHERE lat IS NULL;

ALTER TABLE clean_air_places
  ALTER COLUMN lat SET NOT NULL,
  ALTER COLUMN lon SET NOT NULL,
  ADD CONSTRAINT clean_air_places_lat_check CHECK (lat BETWEEN -90 AND 90),
  ADD CONSTRAINT clean_air_places_lon_check CHECK (lon BETWEEN -180 AND 180),
  DROP COLUMN geom;

-- Hanya backend (service role) yang boleh membaca titik laporan, karena bisa berupa rumah pelapor.
ALTER TABLE citizen_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE clean_air_places ENABLE ROW LEVEL SECURITY;
