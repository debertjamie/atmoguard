-- Mode keluarga (FR14): menyesuaikan family_links dari migrasi 003 dengan kontrak di packages/shared/src/schemas.ts.
-- Tiap anggota punya kondisi kesehatan dan batas peringatan sendiri, sama seperti profil pengguna.

-- Belum pernah ada endpoint yang menulis ke sini, tapi untuk berjaga-jaga migrasi berhenti bila tabelnya sudah berisi.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM family_links) THEN
    RAISE EXCEPTION 'family_links sudah berisi data, migrasi 006 dihentikan';
  END IF;
END $$;

DROP TABLE family_links;

CREATE TABLE family_links (
  link_id BIGSERIAL PRIMARY KEY,
  caregiver_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  member_name TEXT NOT NULL CHECK (char_length(member_name) BETWEEN 1 AND 40),
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE,
  conditions TEXT[] NOT NULL DEFAULT '{none}',
  threshold TEXT NOT NULL DEFAULT 'sensitive' CHECK (threshold IN ('moderate', 'sensitive', 'unhealthy')),
  -- Peringatan terakhir untuk anggota ini, format "YYYY-MM-DD-family-id-kategori", agar tidak berulang di hari yang sama.
  last_alert_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_family_links_caregiver ON family_links (caregiver_id);

-- Kondisi kesehatan anggota keluarga hanya boleh dibaca backend (service role).
ALTER TABLE family_links ENABLE ROW LEVEL SECURITY;
