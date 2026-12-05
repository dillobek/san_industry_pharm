-- San Industry Pharm — asosiy sxema
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============ Foydalanuvchilar, rollar, xavfsizlik ============
CREATE TABLE roles (
  id          SERIAL PRIMARY KEY,
  code        TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  -- {"production":"edit","warehouse":"view", ...}; yo'q modul = ruxsat yo'q
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_system   BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  phone         TEXT UNIQUE NOT NULL,           -- 998XXXXXXXXX
  full_name     TEXT NOT NULL DEFAULT '',
  role_id       INT NOT NULL REFERENCES roles(id),
  telegram_id   BIGINT UNIQUE,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  region        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- OTP kodlar: kodning o'zi emas, faqat HMAC-SHA256 xeshi saqlanadi
CREATE TABLE otp_codes (
  id          BIGSERIAL PRIMARY KEY,
  phone       TEXT NOT NULL,
  purpose     TEXT NOT NULL DEFAULT 'login',
  code_hash   TEXT NOT NULL,
  attempts    INT NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX otp_codes_phone_idx ON otp_codes (phone, created_at DESC);

-- Refresh tokenlar: faqat SHA-256 xeshi saqlanadi
CREATE TABLE refresh_tokens (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT UNIQUE NOT NULL,
  user_agent  TEXT,
  ip          TEXT,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Maxfiy sozlamalar (tokenlar, to'lov kalitlari, OTP provayder): AES-256-GCM
CREATE TABLE secrets (
  key          TEXT PRIMARY KEY,
  ciphertext   TEXT NOT NULL,     -- base64
  iv           TEXT NOT NULL,     -- base64, 12 bayt
  tag          TEXT NOT NULL,     -- base64, 16 bayt
  key_version  INT NOT NULL DEFAULT 1,
  fingerprint  TEXT NOT NULL,     -- HMAC xesh (qiymatni ko'rsatmasdan solishtirish uchun)
  updated_by   BIGINT REFERENCES users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Oddiy (maxfiy bo'lmagan) sozlamalar
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT REFERENCES users(id),
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  meta       JSONB,
  ip         TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Mahsulot va ishlab chiqarish ============
CREATE TABLE products (
  id              SERIAL PRIMARY KEY,
  sku             TEXT UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  form            TEXT NOT NULL CHECK (form IN ('sirop','tomchi','sprey','kapsula','boshqa')),
  volume          TEXT,
  pack_size       INT NOT NULL DEFAULT 1,             -- 1 blokdagi dona
  retail_price    NUMERIC(14,2) NOT NULL DEFAULT 0,   -- dona narxi
  wholesale_price NUMERIC(14,2) NOT NULL DEFAULT 0,   -- ulgurji dona narxi
  wholesale_tiers JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{"min_blocks":10,"price":30000}]
  description     TEXT,
  image_url       TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE materials (
  id       SERIAL PRIMARY KEY,
  code     TEXT UNIQUE NOT NULL,
  name     TEXT NOT NULL,
  kind     TEXT NOT NULL CHECK (kind IN ('raw','pack')),
  unit     TEXT NOT NULL DEFAULT 'kg',
  min_qty  NUMERIC(14,3) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0
);

CREATE TABLE recipes (
  id          SERIAL PRIMARY KEY,
  product_id  INT NOT NULL REFERENCES products(id),
  version     TEXT NOT NULL,
  batch_size  INT NOT NULL,            -- shu retsept necha dona uchun
  is_active   BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (product_id, version)
);
CREATE TABLE recipe_items (
  recipe_id   INT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  material_id INT NOT NULL REFERENCES materials(id),
  qty         NUMERIC(14,3) NOT NULL,
  PRIMARY KEY (recipe_id, material_id)
);

CREATE TABLE batches (
  id             BIGSERIAL PRIMARY KEY,
  code           TEXT UNIQUE NOT NULL,
  product_id     INT NOT NULL REFERENCES products(id),
  recipe_id      INT REFERENCES recipes(id),
  planned_qty    INT NOT NULL,
  produced_qty   INT NOT NULL DEFAULT 0,
  stage          TEXT NOT NULL DEFAULT 'planned'
                 CHECK (stage IN ('planned','materials_issued','production','packaging','qc','released','rejected')),
  line           TEXT,
  shift          TEXT,
  responsible_id BIGINT REFERENCES users(id),
  produced_at    DATE,
  expires_at     DATE,
  unit_cost      NUMERIC(14,2),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE batch_events (
  id         BIGSERIAL PRIMARY KEY,
  batch_id   BIGINT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  action     TEXT NOT NULL,
  note       TEXT,
  user_id    BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Ombor ============
CREATE TABLE stock_lots (
  id          BIGSERIAL PRIMARY KEY,
  item_type   TEXT NOT NULL CHECK (item_type IN ('product','material')),
  product_id  INT REFERENCES products(id),
  material_id INT REFERENCES materials(id),
  lot_code    TEXT NOT NULL,
  qty         NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (qty >= 0),
  expires_at  DATE,
  location    TEXT,
  status      TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','quarantine','blocked')),
  batch_id    BIGINT REFERENCES batches(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((item_type = 'product' AND product_id IS NOT NULL) OR (item_type = 'material' AND material_id IS NOT NULL))
);
CREATE INDEX stock_lots_product_idx ON stock_lots (product_id, expires_at);
CREATE INDEX stock_lots_material_idx ON stock_lots (material_id, expires_at);

CREATE TABLE stock_moves (
  id         BIGSERIAL PRIMARY KEY,
  lot_id     BIGINT NOT NULL REFERENCES stock_lots(id),
  type       TEXT NOT NULL CHECK (type IN ('in','out','adjust','status')),
  qty        NUMERIC(14,3) NOT NULL,
  reason     TEXT,
  ref_type   TEXT,
  ref_id     TEXT,
  user_id    BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Sifat nazorati ============
CREATE TABLE qc_samples (
  id          BIGSERIAL PRIMARY KEY,
  code        TEXT UNIQUE NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('raw','finished','pack')),
  batch_id    BIGINT REFERENCES batches(id),
  lot_id      BIGINT REFERENCES stock_lots(id),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','lab','approved','rejected')),
  analyst_id  BIGINT REFERENCES users(id),
  conclusion  TEXT,
  taken_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at  TIMESTAMPTZ
);
CREATE TABLE qc_results (
  id        BIGSERIAL PRIMARY KEY,
  sample_id BIGINT NOT NULL REFERENCES qc_samples(id) ON DELETE CASCADE,
  parameter TEXT NOT NULL,
  norm      TEXT,
  result    TEXT,
  passed    BOOLEAN
);

-- ============ Mijozlar, buyurtmalar, to'lovlar ============
CREATE TABLE pharmacies (
  id           BIGSERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  inn          TEXT UNIQUE,
  phone        TEXT,
  region       TEXT,
  address      TEXT,
  segment      TEXT NOT NULL DEFAULT 'C' CHECK (segment IN ('A','B','C')),
  agent_id     BIGINT REFERENCES users(id),
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
  user_id      BIGINT REFERENCES users(id),   -- dorixona egasining akkaunti (ilova/bot)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE order_number_seq START 10000;
CREATE TABLE orders (
  id              BIGSERIAL PRIMARY KEY,
  number          TEXT UNIQUE NOT NULL DEFAULT ('B-' || nextval('order_number_seq')),
  customer_id     BIGINT REFERENCES users(id),
  pharmacy_id     BIGINT REFERENCES pharmacies(id),
  agent_id        BIGINT REFERENCES users(id),
  channel         TEXT NOT NULL CHECK (channel IN ('site','app','telegram','agent','crm')),
  mode            TEXT NOT NULL DEFAULT 'piece' CHECK (mode IN ('piece','block')),
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','confirmed','picking','shipping','delivered','cancelled')),
  payment_method  TEXT CHECK (payment_method IN ('cash','click','payme','bank','card','credit')),
  payment_status  TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','partial','paid')),
  subtotal        NUMERIC(14,2) NOT NULL DEFAULT 0,
  delivery_fee    NUMERIC(14,2) NOT NULL DEFAULT 0,
  total           NUMERIC(14,2) NOT NULL DEFAULT 0,
  paid_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
  due_date        DATE,
  contact_name    TEXT,
  contact_phone   TEXT,
  address         TEXT,
  comment         TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX orders_status_idx ON orders (status, created_at DESC);
CREATE TABLE order_items (
  id          BIGSERIAL PRIMARY KEY,
  order_id    BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  INT NOT NULL REFERENCES products(id),
  units       INT NOT NULL CHECK (units > 0),  -- jami dona
  blocks      INT,
  unit_price  NUMERIC(14,2) NOT NULL,
  line_total  NUMERIC(14,2) NOT NULL
);
CREATE TABLE order_events (
  id         BIGSERIAL PRIMARY KEY,
  order_id   BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status     TEXT NOT NULL,
  user_id    BIGINT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE invoice_number_seq START 1000;
CREATE TABLE invoices (
  id               BIGSERIAL PRIMARY KEY,
  number           TEXT UNIQUE NOT NULL DEFAULT ('HF-' || to_char(now(),'YYYY') || '-' || nextval('invoice_number_seq')),
  order_id         BIGINT UNIQUE NOT NULL REFERENCES orders(id),
  efaktura_status  TEXT NOT NULL DEFAULT 'draft' CHECK (efaktura_status IN ('draft','sent','signed','rejected')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id              BIGSERIAL PRIMARY KEY,
  order_id        BIGINT REFERENCES orders(id),
  pharmacy_id     BIGINT REFERENCES pharmacies(id),
  provider        TEXT NOT NULL CHECK (provider IN ('cash','click','payme','bank','card')),
  amount          NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  agent_id        BIGINT REFERENCES users(id),
  provider_txn_id TEXT,
  meta            JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payme_transactions (
  id           BIGSERIAL PRIMARY KEY,
  payme_id     TEXT UNIQUE NOT NULL,
  order_id     BIGINT NOT NULL REFERENCES orders(id),
  amount       BIGINT NOT NULL,          -- tiyin
  state        INT NOT NULL,             -- 1 yaratildi, 2 bajarildi, -1/-2 bekor
  create_time  BIGINT NOT NULL,
  perform_time BIGINT NOT NULL DEFAULT 0,
  cancel_time  BIGINT NOT NULL DEFAULT 0,
  reason       INT
);

CREATE TABLE click_transactions (
  id               BIGSERIAL PRIMARY KEY,
  click_trans_id   BIGINT UNIQUE NOT NULL,
  order_id         BIGINT NOT NULL REFERENCES orders(id),
  amount           NUMERIC(14,2) NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('prepared','completed','cancelled')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Sotuv agentlari ============
CREATE TABLE agent_stock (
  agent_id   BIGINT NOT NULL REFERENCES users(id),
  product_id INT NOT NULL REFERENCES products(id),
  units      INT NOT NULL DEFAULT 0 CHECK (units >= 0),
  PRIMARY KEY (agent_id, product_id)
);

-- Agentning korxona oldidagi balansi = tasdiqlangan yozuvlar delta yig'indisi
CREATE TABLE agent_ledger (
  id          BIGSERIAL PRIMARY KEY,
  agent_id    BIGINT NOT NULL REFERENCES users(id),
  type        TEXT NOT NULL CHECK (type IN ('stock_in','stock_return','sale','collect','handover','adjust')),
  amount      NUMERIC(14,2) NOT NULL,          -- so'mdagi qiymat (doim musbat)
  balance_delta NUMERIC(14,2) NOT NULL,        -- balansga ta'siri (+/-)
  items       JSONB,                           -- [{"product_id":1,"units":24}]
  pharmacy_id BIGINT REFERENCES pharmacies(id),
  order_id    BIGINT REFERENCES orders(id),
  status      TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending','approved','rejected')),
  note        TEXT,
  decided_by  BIGINT REFERENCES users(id),
  decided_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX agent_ledger_agent_idx ON agent_ledger (agent_id, created_at DESC);

CREATE TABLE approvals (
  id         BIGSERIAL PRIMARY KEY,
  type       TEXT NOT NULL CHECK (type IN ('stock_request','handover','discount','return')),
  agent_id   BIGINT NOT NULL REFERENCES users(id),
  ledger_id  BIGINT REFERENCES agent_ledger(id),
  payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by BIGINT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Moliya ============
CREATE TABLE cash_accounts (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cash','bank','online'))
);
CREATE TABLE cash_transactions (
  id          BIGSERIAL PRIMARY KEY,
  account_id  INT NOT NULL REFERENCES cash_accounts(id),
  direction   TEXT NOT NULL CHECK (direction IN ('in','out')),
  amount      NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  category    TEXT NOT NULL,
  description TEXT,
  ref_type    TEXT,
  ref_id      TEXT,
  user_id     BIGINT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ Logistika ============
CREATE TABLE trips (
  id         BIGSERIAL PRIMARY KEY,
  code       TEXT UNIQUE NOT NULL,
  driver_id  BIGINT REFERENCES users(id),
  vehicle    TEXT,
  route_name TEXT,
  trip_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  status     TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','loading','on_road','done')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE trip_stops (
  id           BIGSERIAL PRIMARY KEY,
  trip_id      BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  order_id     BIGINT NOT NULL REFERENCES orders(id),
  seq          INT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','arrived','delivered','failed')),
  delivered_at TIMESTAMPTZ
);

-- ============ Xodimlar ============
CREATE TABLE employees (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT UNIQUE REFERENCES users(id),
  full_name  TEXT NOT NULL,
  position   TEXT NOT NULL,
  department TEXT NOT NULL,
  shift      TEXT,
  pay_type   TEXT NOT NULL DEFAULT 'salary' CHECK (pay_type IN ('salary','piece','bonus')),
  salary     NUMERIC(14,2) NOT NULL DEFAULT 0,
  hired_at   DATE,
  is_active  BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE attendance (
  employee_id BIGINT NOT NULL REFERENCES employees(id),
  day         DATE NOT NULL,
  check_in    TIMESTAMPTZ,
  check_out   TIMESTAMPTZ,
  source      TEXT,
  PRIMARY KEY (employee_id, day)
);

-- ============ CRM ============
CREATE TABLE campaigns (
  id           SERIAL PRIMARY KEY,
  platform     TEXT NOT NULL CHECK (platform IN ('instagram','facebook','telegram','site','other')),
  name         TEXT NOT NULL,
  utm_campaign TEXT UNIQUE,
  meta_form_id TEXT UNIQUE,
  spend        NUMERIC(14,2) NOT NULL DEFAULT 0,
  period_start DATE,
  period_end   DATE
);

CREATE TABLE leads (
  id               BIGSERIAL PRIMARY KEY,
  source           TEXT NOT NULL CHECK (source IN ('instagram','telegram','facebook','site','call','other')),
  name             TEXT,
  phone            TEXT,
  pharmacy_name    TEXT,
  region           TEXT,
  message          TEXT,
  stage            TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','offer','negotiation','won','lost')),
  assignee_id      BIGINT REFERENCES users(id),
  estimated_amount NUMERIC(14,2),
  campaign_id      INT REFERENCES campaigns(id),
  pharmacy_id      BIGINT REFERENCES pharmacies(id),
  order_id         BIGINT REFERENCES orders(id),
  external_id      TEXT UNIQUE,   -- masalan Meta leadgen_id
  utm              JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX leads_stage_idx ON leads (stage, created_at DESC);
CREATE TABLE lead_notes (
  id         BIGSERIAL PRIMARY KEY,
  lead_id    BIGINT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id    BIGINT REFERENCES users(id),
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE tasks (
  id          BIGSERIAL PRIMARY KEY,
  lead_id     BIGINT REFERENCES leads(id) ON DELETE CASCADE,
  assignee_id BIGINT REFERENCES users(id),
  title       TEXT NOT NULL,
  due_at      TIMESTAMPTZ,
  done        BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE conversations (
  id              BIGSERIAL PRIMARY KEY,
  channel         TEXT NOT NULL CHECK (channel IN ('telegram','instagram','facebook','site')),
  external_id     TEXT NOT NULL,
  title           TEXT,
  lead_id         BIGINT REFERENCES leads(id),
  pharmacy_id     BIGINT REFERENCES pharmacies(id),
  assignee_id     BIGINT REFERENCES users(id),
  unread          INT NOT NULL DEFAULT 0,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel, external_id)
);
CREATE TABLE messages (
  id              BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction       TEXT NOT NULL CHECK (direction IN ('in','out')),
  text            TEXT NOT NULL,
  sender_user_id  BIGINT REFERENCES users(id),
  external_id     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
