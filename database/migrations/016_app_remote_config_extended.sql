-- Extended mobile remote config (feature flags, maintenance, economy, announcements).
ALTER TABLE app_remote_config
  ADD COLUMN IF NOT EXISTS banner_ads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS interstitial_ads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS rewarded_ads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS interstitial_every_n_quizzes INTEGER NOT NULL DEFAULT 3 CHECK (interstitial_every_n_quizzes >= 1),

  ADD COLUMN IF NOT EXISTS premium_subscription_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS global_search_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS battle_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS friend_challenges_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS quests_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS shop_enabled BOOLEAN NOT NULL DEFAULT TRUE,

  ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS maintenance_message TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS min_app_version_android TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS min_app_version_ios TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS force_update_url TEXT NOT NULL DEFAULT '',

  ADD COLUMN IF NOT EXISTS daily_reward_gems INTEGER NOT NULL DEFAULT 5 CHECK (daily_reward_gems >= 0),
  ADD COLUMN IF NOT EXISTS rewarded_ad_gems INTEGER NOT NULL DEFAULT 3 CHECK (rewarded_ad_gems >= 0),
  ADD COLUMN IF NOT EXISTS rewarded_ad_max_per_day INTEGER NOT NULL DEFAULT 8 CHECK (rewarded_ad_max_per_day >= 0),
  ADD COLUMN IF NOT EXISTS lives_max INTEGER NOT NULL DEFAULT 5 CHECK (lives_max >= 1),
  ADD COLUMN IF NOT EXISTS life_refill_minutes INTEGER NOT NULL DEFAULT 30 CHECK (life_refill_minutes >= 1),
  ADD COLUMN IF NOT EXISTS anonymous_quiz_limit INTEGER NOT NULL DEFAULT 3 CHECK (anonymous_quiz_limit >= 0),

  ADD COLUMN IF NOT EXISTS announcement_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS announcement_title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS announcement_body TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS announcement_route TEXT NOT NULL DEFAULT '';
