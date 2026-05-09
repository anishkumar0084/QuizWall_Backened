CREATE TABLE friend_quiz_challenges (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  invite_code VARCHAR(10) NOT NULL UNIQUE,
  creator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id UUID REFERENCES users(id) ON DELETE SET NULL,
  category_id UUID NOT NULL REFERENCES categories(id),
  difficulty VARCHAR(10) NOT NULL DEFAULT 'medium',
  question_ids UUID[] NOT NULL CHECK (array_length(question_ids, 1) >= 1),
  creator_score INTEGER,
  creator_correct INTEGER,
  creator_submitted_at TIMESTAMPTZ,
  opponent_score INTEGER,
  opponent_correct INTEGER,
  opponent_submitted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_fqc_code ON friend_quiz_challenges (invite_code);
CREATE INDEX idx_fqc_creator ON friend_quiz_challenges (creator_id);
CREATE INDEX idx_fqc_expires ON friend_quiz_challenges (expires_at);
