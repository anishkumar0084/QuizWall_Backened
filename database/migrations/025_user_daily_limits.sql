CREATE TABLE IF NOT EXISTS user_daily_purchased_limits (
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  extra_questions INTEGER NOT NULL DEFAULT 0 CHECK (extra_questions >= 0),
  extra_battles INTEGER NOT NULL DEFAULT 0 CHECK (extra_battles >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, date)
);
