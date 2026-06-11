-- Migration: Add leaderboard wins tracking columns and gamification reset logs table
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS weekly_wins_gold INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weekly_wins_silver INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS weekly_wins_bronze INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS gamification_reset_logs (
  id VARCHAR(50) PRIMARY KEY,
  last_run_at TIMESTAMPTZ NOT NULL,
  last_period_key VARCHAR(50) NOT NULL
);
