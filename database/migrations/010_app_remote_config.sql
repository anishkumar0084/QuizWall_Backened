CREATE TABLE IF NOT EXISTS app_remote_config (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  CONSTRAINT single_row CHECK (id = 1),
  ads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  admob_banner_unit_id TEXT NOT NULL DEFAULT '',
  admob_rewarded_unit_id TEXT NOT NULL DEFAULT '',
  admob_interstitial_unit_id TEXT NOT NULL DEFAULT '',
  default_fcm_topic TEXT NOT NULL DEFAULT 'quizwala_general',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO app_remote_config (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;
