-- Migration to add Gemini API Key dynamic configuration
ALTER TABLE app_remote_config
  ADD COLUMN IF NOT EXISTS gemini_api_key TEXT NOT NULL DEFAULT '';
