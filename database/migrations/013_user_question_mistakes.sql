CREATE TABLE user_question_mistakes (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id),
  wrong_count INTEGER NOT NULL DEFAULT 1 CHECK (wrong_count >= 1),
  last_wrong_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, question_id)
);

CREATE INDEX idx_uqm_user_category ON user_question_mistakes (user_id, category_id);
CREATE INDEX idx_uqm_user_last ON user_question_mistakes (user_id, last_wrong_at DESC);

ALTER TABLE quiz_sessions
  ADD COLUMN IF NOT EXISTS is_practice_review BOOLEAN NOT NULL DEFAULT false;
