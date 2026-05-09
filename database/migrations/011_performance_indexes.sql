-- Hot-path indexes (idempotent for existing DBs that already ran ensure-schema)
CREATE INDEX IF NOT EXISTS idx_questions_category_difficulty_active
  ON questions (category_id, difficulty, is_active)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_quiz_sessions_user_completed
  ON quiz_sessions (user_id, completed_at DESC);
