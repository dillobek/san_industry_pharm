-- Admin panel (ERP/CRM) uchun login + parol
ALTER TABLE users
  ADD COLUMN username            TEXT,
  ADD COLUMN password_hash       TEXT,          -- scrypt (tuz + xesh), asl parol saqlanmaydi
  ADD COLUMN failed_logins       INT NOT NULL DEFAULT 0,
  ADD COLUMN locked_until        TIMESTAMPTZ,
  ADD COLUMN password_changed_at TIMESTAMPTZ;

-- Xodimda telefon bo'lmasligi mumkin (faqat login/parol)
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;

CREATE UNIQUE INDEX users_username_uq ON users (lower(username)) WHERE username IS NOT NULL;
