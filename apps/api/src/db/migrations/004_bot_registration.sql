-- Botda ro'yxatdan o'tish: /start → ism-familiya → telefon. Oraliq holat shu yerda saqlanadi.
CREATE TABLE bot_registrations (
  telegram_id BIGINT PRIMARY KEY,
  step        TEXT NOT NULL CHECK (step IN ('name','phone')),
  full_name   TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Katta buyurtma so'rovlari yuboriladigan Telegram guruhi (ERP → Sozlamalar)
INSERT INTO settings (key, value) VALUES ('telegram.big_order_chat_id', '""') ON CONFLICT (key) DO NOTHING;
