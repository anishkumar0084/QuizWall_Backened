-- Persisted live PvP battle results (also created at runtime by ensure-schema for older DBs).
CREATE TABLE IF NOT EXISTS live_battle_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  room_id TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(id),
  mode VARCHAR(20) NOT NULL,
  player_a_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  player_b_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  winner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  score_a INTEGER NOT NULL,
  score_b INTEGER NOT NULL,
  question_ids UUID[] NOT NULL CHECK (array_length(question_ids, 1) >= 1),
  ended_by_disconnect BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_battle_created ON live_battle_sessions (created_at DESC);
