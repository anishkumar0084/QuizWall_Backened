-- User study goal (cohort for leaderboard + sync with app target exam).
-- Slugs must exist in study_goals (FK).

INSERT INTO study_goals (slug, name, name_hindi, description, sort_order, is_active) VALUES
  ('jee', 'JEE (Main & Advanced)', 'जेईई', 'Engineering entrance preparation.', 20, TRUE),
  ('ssc', 'SSC / Government exams', 'एसएससी', 'Staff Selection and related exams.', 30, TRUE),
  ('upsc', 'UPSC / Civil Services', 'यूपीएससी', 'Union and state civil services.', 40, TRUE),
  ('placement', 'Campus placement & aptitude', 'प्लेसमेंट', 'Aptitude and interview prep.', 50, TRUE)
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE users ADD COLUMN IF NOT EXISTS target_exam VARCHAR(32) NOT NULL DEFAULT 'general';

DO $$
BEGIN
  ALTER TABLE users ADD CONSTRAINT fk_users_target_exam
    FOREIGN KEY (target_exam) REFERENCES study_goals (slug);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END$$;
