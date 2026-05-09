-- Study goals / exam tracks: categories attach to one slug; mobile can filter via ?goal=
CREATE TABLE IF NOT EXISTS study_goals (
  slug VARCHAR(32) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  name_hindi VARCHAR(120),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO study_goals (slug, name, name_hindi, description, sort_order) VALUES
  ('general', 'General knowledge', 'सामान्य ज्ञान', 'Mixed topics — global-friendly quizzes.', 0),
  ('neet', 'NEET (UG)', 'नीट', 'Medical entrance — Physics, Chemistry, Biology.', 10)
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE categories ADD COLUMN IF NOT EXISTS goal_slug VARCHAR(32) NOT NULL DEFAULT 'general';

ALTER TABLE categories DROP CONSTRAINT IF EXISTS fk_categories_study_goal;
ALTER TABLE categories ADD CONSTRAINT fk_categories_study_goal
  FOREIGN KEY (goal_slug) REFERENCES study_goals (slug);

CREATE INDEX IF NOT EXISTS idx_categories_goal_active ON categories (goal_slug, is_active)
  WHERE is_active = TRUE;
