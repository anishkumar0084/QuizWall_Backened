CREATE TABLE IF NOT EXISTS user_shop_inventory (
  user_id UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  inv_fifty_fifty INTEGER NOT NULL DEFAULT 0 CHECK (inv_fifty_fifty >= 0),
  inv_time_freeze INTEGER NOT NULL DEFAULT 0 CHECK (inv_time_freeze >= 0),
  inv_xp_booster INTEGER NOT NULL DEFAULT 0 CHECK (inv_xp_booster >= 0),
  inv_streak_shield INTEGER NOT NULL DEFAULT 0 CHECK (inv_streak_shield >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
