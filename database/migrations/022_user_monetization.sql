-- Migration to track user monetization behaviors and ad preferences
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS purchase_intent_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ad_tier VARCHAR(20) NOT NULL DEFAULT 'low_ads',
  ADD COLUMN IF NOT EXISTS last_nudge_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS premium_click_count INTEGER NOT NULL DEFAULT 0;
