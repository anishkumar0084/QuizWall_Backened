import { pool } from './database';
import { logger } from './logger';

/**
 * Ensures tables added after initial deploy exist (Docker initdb only runs on empty volume).
 * Safe for production: CREATE IF NOT EXISTS only.
 */
export async function ensureOptionalTables(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  logger.info('Schema guard: schema_migrations ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS anonymous_quiz_usage (
      device_id VARCHAR(200) PRIMARY KEY,
      completed_quizzes INTEGER NOT NULL DEFAULT 0 CHECK (completed_quizzes >= 0),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);
  logger.info('Schema guard: anonymous_quiz_usage ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_remote_config (
      id SMALLINT PRIMARY KEY DEFAULT 1,
      CONSTRAINT app_remote_config_single_row CHECK (id = 1),
      ads_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      admob_banner_unit_id TEXT NOT NULL DEFAULT '',
      admob_rewarded_unit_id TEXT NOT NULL DEFAULT '',
      admob_interstitial_unit_id TEXT NOT NULL DEFAULT '',
      default_fcm_topic TEXT NOT NULL DEFAULT 'quizwala_general',
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await pool.query(`
    INSERT INTO app_remote_config (id) VALUES (1)
    ON CONFLICT (id) DO NOTHING;
  `);
  logger.info('Schema guard: app_remote_config ready');

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_questions_category_difficulty_active
    ON questions (category_id, difficulty, is_active)
    WHERE is_active = true;
  `);
  logger.info('Schema guard: idx_questions_category_difficulty_active ready');

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_quiz_sessions_user_completed
    ON quiz_sessions (user_id, completed_at DESC);
  `);
  logger.info('Schema guard: idx_quiz_sessions_user_completed ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS friend_quiz_challenges (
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
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_fqc_code ON friend_quiz_challenges (invite_code);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_fqc_creator ON friend_quiz_challenges (creator_id);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_fqc_expires ON friend_quiz_challenges (expires_at);
  `);
  logger.info('Schema guard: friend_quiz_challenges ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_question_mistakes (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      category_id UUID NOT NULL REFERENCES categories(id),
      wrong_count INTEGER NOT NULL DEFAULT 1 CHECK (wrong_count >= 1),
      last_wrong_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, question_id)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_uqm_user_category ON user_question_mistakes (user_id, category_id);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_uqm_user_last ON user_question_mistakes (user_id, last_wrong_at DESC);
  `);
  logger.info('Schema guard: user_question_mistakes ready');

  await pool.query(`
    ALTER TABLE quiz_sessions
      ADD COLUMN IF NOT EXISTS is_practice_review BOOLEAN NOT NULL DEFAULT false;
  `);
  logger.info('Schema guard: quiz_sessions.is_practice_review ready');

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS gems INTEGER NOT NULL DEFAULT 0 CHECK (gems >= 0);
  `);
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS last_daily_reward_claim_date DATE;
  `);
  logger.info('Schema guard: users.gems + last_daily_reward_claim_date ready');

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS lives_current INTEGER;
  `);
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS lives_refill_cursor TIMESTAMPTZ;
  `);
  await pool.query(`
    UPDATE users SET lives_current = 5 WHERE lives_current IS NULL;
  `);
  await pool.query(`
    ALTER TABLE users
      ALTER COLUMN lives_current SET DEFAULT 5;
  `);
  await pool.query(`
    ALTER TABLE users
      ALTER COLUMN lives_current SET NOT NULL;
  `);
  logger.info('Schema guard: users hearts (lives) ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS live_battle_sessions (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      room_id TEXT NOT NULL,
      category_id UUID NOT NULL REFERENCES categories(id),
      mode VARCHAR(20) NOT NULL,
      player_a_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      player_b_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      winner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      score_a INTEGER NOT NULL,
      score_b INTEGER NOT NULL,
      question_ids UUID[] NOT NULL CHECK (array_length(question_ids, 1) >= 1),
      ended_by_disconnect BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_live_battle_created ON live_battle_sessions (created_at DESC);
  `);
  logger.info('Schema guard: live_battle_sessions ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS study_goals (
      slug VARCHAR(32) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      name_hindi VARCHAR(120),
      description TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      sort_order INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    INSERT INTO study_goals (slug, name, name_hindi, description, sort_order) VALUES
      ('general', 'General knowledge', 'सामान्य ज्ञान', 'Mixed topics — global-friendly quizzes.', 0),
      ('neet', 'NEET (UG)', 'नीट', 'Medical entrance — Physics, Chemistry, Biology.', 10)
    ON CONFLICT (slug) DO NOTHING;
  `);
  await pool.query(`
    ALTER TABLE categories ADD COLUMN IF NOT EXISTS goal_slug VARCHAR(32) NOT NULL DEFAULT 'general';
  `);
  await pool.query(`
    DO $$
    BEGIN
      ALTER TABLE categories ADD CONSTRAINT fk_categories_study_goal
        FOREIGN KEY (goal_slug) REFERENCES study_goals (slug);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END$$;
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_categories_goal_active ON categories (goal_slug, is_active)
      WHERE is_active = true;
  `);
  logger.info('Schema guard: study_goals + categories.goal_slug ready');

  await pool.query(`
    INSERT INTO study_goals (slug, name, name_hindi, description, sort_order, is_active) VALUES
      ('jee', 'JEE (Main & Advanced)', 'जेईई', 'Engineering entrance preparation.', 20, TRUE),
      ('ssc', 'SSC / Government exams', 'एसएससी', 'Staff Selection and related exams.', 30, TRUE),
      ('upsc', 'UPSC / Civil Services', 'यूपीएससी', 'Union and state civil services.', 40, TRUE),
      ('placement', 'Campus placement & aptitude', 'प्लेसमेंट', 'Aptitude and interview prep.', 50, TRUE)
    ON CONFLICT (slug) DO NOTHING;
  `);
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS target_exam VARCHAR(32) NOT NULL DEFAULT 'general';
  `);
  await pool.query(`
    DO $$
    BEGIN
      ALTER TABLE users ADD CONSTRAINT fk_users_target_exam
        FOREIGN KEY (target_exam) REFERENCES study_goals (slug);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END$$;
  `);
  logger.info('Schema guard: users.target_exam + extra study_goals ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_quest_claims (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      quest_id VARCHAR(64) NOT NULL,
      period_key VARCHAR(48) NOT NULL,
      gems_granted INTEGER NOT NULL DEFAULT 0 CHECK (gems_granted >= 0),
      xp_granted INTEGER NOT NULL DEFAULT 0 CHECK (xp_granted >= 0),
      claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, quest_id, period_key)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_user_quest_claims_user ON user_quest_claims (user_id, claimed_at DESC);
  `);
  logger.info('Schema guard: user_quest_claims ready');
}
