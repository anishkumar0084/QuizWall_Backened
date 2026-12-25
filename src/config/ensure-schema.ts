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
      default_fcm_topic TEXT NOT NULL DEFAULT 'nebulaquiz_general',
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  await pool.query(`
    INSERT INTO app_remote_config (id) VALUES (1)
    ON CONFLICT (id) DO NOTHING;
  `);
  logger.info('Schema guard: app_remote_config ready');

  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS banner_ads_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS interstitial_ads_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS rewarded_ads_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS interstitial_every_n_quizzes INTEGER NOT NULL DEFAULT 3;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS premium_subscription_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS global_search_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS battle_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS friend_challenges_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS quests_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS shop_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS maintenance_message TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS min_app_version_android TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS min_app_version_ios TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS force_update_url TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS daily_reward_gems INTEGER NOT NULL DEFAULT 5;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS rewarded_ad_gems INTEGER NOT NULL DEFAULT 3;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS rewarded_ad_max_per_day INTEGER NOT NULL DEFAULT 8;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS lives_max INTEGER NOT NULL DEFAULT 5;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS life_refill_minutes INTEGER NOT NULL DEFAULT 30;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS anonymous_quiz_limit INTEGER NOT NULL DEFAULT 3;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS announcement_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS announcement_title TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS announcement_body TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS announcement_route TEXT NOT NULL DEFAULT '';
  `);
  logger.info('Schema guard: app_remote_config extended columns ready');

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
      ADD COLUMN IF NOT EXISTS rewarded_ad_claims_utc_date DATE;
  `);
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS rewarded_ad_claims_count INTEGER NOT NULL DEFAULT 0;
  `);
  logger.info('Schema guard: users.rewarded_ad_claims_* ready');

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
      ('placement', 'Campus placement & aptitude', 'प्लेसमेंट', 'Aptitude and interview prep.', 50, TRUE),
      ('sat', 'SAT Prep', NULL, 'Scholastic Assessment Test preparation for college admission.', 60, TRUE),
      ('gre', 'GRE Prep', NULL, 'Graduate Record Examinations preparation for graduate school.', 70, TRUE),
      ('ielts', 'IELTS Prep', NULL, 'International English Language Testing System prep.', 80, TRUE),
      ('toefl', 'TOEFL Prep', NULL, 'Test of English as a Foreign Language preparation.', 90, TRUE),
      ('gmat', 'GMAT Prep', NULL, 'Graduate Management Admission Test preparation.', 100, TRUE)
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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_otps (
      email VARCHAR(255) PRIMARY KEY,
      otp_hash VARCHAR(255) NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      verified_at TIMESTAMPTZ,
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_password_reset_otps_expires ON password_reset_otps (expires_at);
  `);
  logger.info('Schema guard: password_reset_otps ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_shop_inventory (
      user_id UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
      inv_fifty_fifty INTEGER NOT NULL DEFAULT 0 CHECK (inv_fifty_fifty >= 0),
      inv_time_freeze INTEGER NOT NULL DEFAULT 0 CHECK (inv_time_freeze >= 0),
      inv_xp_booster INTEGER NOT NULL DEFAULT 0 CHECK (inv_xp_booster >= 0),
      inv_streak_shield INTEGER NOT NULL DEFAULT 0 CHECK (inv_streak_shield >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  logger.info('Schema guard: user_shop_inventory ready');

  await pool.query(`
    ALTER TABLE app_remote_config
      ADD COLUMN IF NOT EXISTS razorpay_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS razorpay_key_id TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS razorpay_key_secret TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS razorpay_webhook_secret TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS checkout_base_url TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS google_play_iap_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS apple_iap_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS payments_test_mode BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS gem_packs_json JSONB NOT NULL DEFAULT '[]'::jsonb;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS subscription_plans_json JSONB NOT NULL DEFAULT '[]'::jsonb;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS revenuecat_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS revenuecat_api_key_android TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS revenuecat_api_key_ios TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS revenuecat_entitlement_id TEXT NOT NULL DEFAULT 'premium';
  `);
  logger.info('Schema guard: app_remote_config payment columns ready');

  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_plan VARCHAR(32);
  `);
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_orders (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_type VARCHAR(20) NOT NULL CHECK (product_type IN ('gem_pack', 'subscription')),
      product_id VARCHAR(64) NOT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      currency VARCHAR(3) NOT NULL DEFAULT 'INR',
      razorpay_order_id VARCHAR(100),
      status VARCHAR(20) NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
      gems_granted INTEGER NOT NULL DEFAULT 0,
      premium_plan VARCHAR(32),
      premium_until TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      paid_at TIMESTAMPTZ
    );
  `);
  logger.info('Schema guard: payment_orders ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS suspicious_activity_logs (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      activity_type VARCHAR(50) NOT NULL,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  logger.info('Schema guard: suspicious_activity_logs ready');

  // Seed NebulaQuiz AI Bot user if not exists
  await pool.query(`
    INSERT INTO users (id, name, email, password_hash, target_exam, role, is_active)
    VALUES ('00000000-0000-0000-0000-000000000000', 'NebulaQuiz AI Bot', 'bot@nebulaquiz.com', '$2b$10$dummyhashplaceholderforbotuserdontuseit', 'general', 'user', true)
    ON CONFLICT (id) DO NOTHING;
  `);
  await pool.query(`
    INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
    VALUES ('00000000-0000-0000-0000-000000000000', 0, 0, 0, NULL)
    ON CONFLICT (user_id) DO NOTHING;
  `);
  logger.info('Schema guard: NebulaQuiz AI Bot user seeded');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS question_reports (
      id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
      reason      VARCHAR(100),
      resolved    BOOLEAN NOT NULL DEFAULT false,
      created_at  TIMESTAMP DEFAULT NOW()
    );
  `);
  logger.info('Schema guard: question_reports table ready');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS revenuecat_webhook_events (
      event_id    VARCHAR(128) PRIMARY KEY,
      event_type  VARCHAR(64) NOT NULL,
      user_id     UUID,
      product_id  VARCHAR(128),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  logger.info('Schema guard: revenuecat_webhook_events table ready');

  // Server-driven community, sharing, and retention knobs (zero app update needed)
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS telegram_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS telegram_url TEXT NOT NULL DEFAULT 'https://t.me/nebulaquizai';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS telegram_title TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS telegram_subtitle TEXT NOT NULL DEFAULT '';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS share_app_url TEXT NOT NULL DEFAULT 'https://apncodix.com/site/nebulaquiz-ai';
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS daily_free_questions_limit INTEGER NOT NULL DEFAULT 40;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS daily_free_battles_limit INTEGER NOT NULL DEFAULT 5;
  `);
  await pool.query(`
    ALTER TABLE app_remote_config ADD COLUMN IF NOT EXISTS ad_free_grace_days INTEGER NOT NULL DEFAULT 2;
  `);
  logger.info('Schema guard: app_remote_config community & retention columns ready');
}
