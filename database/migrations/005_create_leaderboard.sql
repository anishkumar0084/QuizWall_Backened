CREATE TABLE leaderboard (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  total_score INTEGER DEFAULT 0,
  total_quizzes INTEGER DEFAULT 0,
  avg_score DECIMAL(5,2) DEFAULT 0,
  rank INTEGER,
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_leaderboard_score ON leaderboard(total_score DESC);
