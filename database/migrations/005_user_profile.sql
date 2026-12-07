-- Profil pengguna disimpan di tabel users, bukan lagi di memori backend yang hilang saat container tidur.
-- Kondisi kesehatan dan batas peringatan sudah ada (conditions, alert_threshold), yang ditambah hanya status
-- onboarding dan preferensi notifikasi. Pengguna lama diminta mengisi onboarding sekali lagi.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS onboarded BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS prefs JSONB NOT NULL
    DEFAULT '{"realtime": true, "daily": true, "forecast": true, "weekly": false}'::jsonb;
