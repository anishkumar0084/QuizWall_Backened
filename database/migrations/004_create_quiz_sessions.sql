CREATE TABLE quiz_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID REFERENCES categories(id),
  total_questions INTEGER NOT NULL,
  correct_answers INTEGER DEFAULT 0,
  score INTEGER DEFAULT 0,
  time_taken_seconds INTEGER DEFAULT 0,
  is_daily_challenge BOOLEAN DEFAULT false,
  completed_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_sessions_user ON quiz_sessions(user_id);
CREATE INDEX idx_sessions_daily ON quiz_sessions(is_daily_challenge, completed_at);
