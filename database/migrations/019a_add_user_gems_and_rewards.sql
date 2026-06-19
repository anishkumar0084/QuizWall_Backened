-- Add gems, last daily reward claim date, and weekly wins columns to the users table.
-- These were present in prisma schema but missing from raw SQL migrations.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS gems INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_daily_reward_claim_date DATE,
  ADD COLUMN IF NOT EXISTS weekly_wins_gold INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weekly_wins_silver INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weekly_wins_bronze INTEGER NOT NULL DEFAULT 0;
