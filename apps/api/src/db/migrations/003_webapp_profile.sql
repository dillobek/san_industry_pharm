-- WebApp profili: interfeys tili va "Agent bo'lish" arizalari
ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz','oz','ru'));

CREATE TABLE agent_applications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name   TEXT NOT NULL,
  region      TEXT NOT NULL,
  experience  TEXT,
  comment     TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  lead_id     BIGINT REFERENCES leads(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX agent_applications_user_idx ON agent_applications (user_id, created_at DESC);
