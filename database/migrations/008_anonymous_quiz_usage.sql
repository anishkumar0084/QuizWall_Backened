CREATE TABLE IF NOT EXISTS anonymous_quiz_usage (
  device_id VARCHAR(200) PRIMARY KEY,
  completed_quizzes INTEGER NOT NULL DEFAULT 0 CHECK (completed_quizzes >= 0),
  updated_at TIMESTAMP DEFAULT NOW()
);
