-- Tracks per-user quest reward claims idempotently per calendar period.

CREATE TABLE IF NOT EXISTS user_quest_claims (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  quest_id VARCHAR(64) NOT NULL,
  period_key VARCHAR(48) NOT NULL,
  gems_granted INTEGER NOT NULL DEFAULT 0 CHECK (gems_granted >= 0),
  xp_granted INTEGER NOT NULL DEFAULT 0 CHECK (xp_granted >= 0),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, quest_id, period_key)
);

CREATE INDEX IF NOT EXISTS idx_user_quest_claims_user ON user_quest_claims (user_id, claimed_at DESC);
