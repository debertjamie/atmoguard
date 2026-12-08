-- Web Push: satu baris per browser yang mengaktifkan notifikasi.
-- Kota dan batas peringatan disimpan di sini supaya pengecek terjadwal tidak butuh data profil.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  clerk_user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  location_id BIGINT NOT NULL REFERENCES locations(location_id) ON DELETE CASCADE,
  threshold TEXT NOT NULL CHECK (threshold IN ('moderate', 'sensitive', 'unhealthy')),
  -- Peringatan terakhir yang terkirim, format "YYYY-MM-DD-kategori", agar tidak berulang di hari yang sama.
  last_alert_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_location
  ON push_subscriptions (location_id);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON push_subscriptions (clerk_user_id);

-- Hanya backend (service role) yang boleh membaca kunci langganan.
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
