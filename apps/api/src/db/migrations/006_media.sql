-- Mahsulot rasmlari va boshqa media: bazada saqlanadi, /api/media/:id orqali beriladi
-- (alohida disk papkasi yoki nginx sozlamasi kerak emas, zaxira nusxaga ham kiradi)
CREATE TABLE IF NOT EXISTS media (
  id         SERIAL PRIMARY KEY,
  sha256     TEXT UNIQUE NOT NULL,
  mime       TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  size       INT NOT NULL,
  data       BYTEA NOT NULL,
  name       TEXT,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
