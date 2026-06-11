-- ============================================================================
-- Comprehensive Performance Indexes for Production Readiness - SIMPLIFIED
-- Migration: 020_v2
-- ============================================================================

-- USERS TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_users_total_score_desc ON users(total_score DESC, id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_users_target_exam_score ON users(target_exam, total_score DESC) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_users_gems_desc ON users(gems DESC);
CREATE INDEX IF NOT EXISTS idx_users_last_played ON users(last_played_at DESC) WHERE last_played_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_active_created ON users(is_active, created_at DESC);

-- QUIZ SESSIONS TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_user_category_practice ON quiz_sessions(user_id, category_id, completed_at DESC) WHERE is_practice_review = false AND category_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_user_daily ON quiz_sessions(user_id, is_daily_challenge, completed_at DESC) WHERE is_daily_challenge = true;
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_category_completed ON quiz_sessions(category_id, completed_at DESC) WHERE category_id IS NOT NULL;

-- CATEGORIES TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_categories_goal_active_sort ON categories(goal_slug, is_active, sort_order, id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_categories_name_active ON categories(name, id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_categories_active_count ON categories(is_active, question_count DESC);

-- QUESTIONS TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_questions_active_category ON questions(is_active, category_id, difficulty) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_questions_play_count ON questions(play_count DESC, id);
CREATE INDEX IF NOT EXISTS idx_questions_language_active ON questions(language, is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_questions_source_created ON questions(source, created_at DESC);

-- LEADERBOARD TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_leaderboard_score_rank ON leaderboard(total_score DESC, rank, id);
CREATE INDEX IF NOT EXISTS idx_leaderboard_user_score ON leaderboard(user_id, total_score DESC);
CREATE INDEX IF NOT EXISTS idx_leaderboard_avg_score ON leaderboard(avg_score DESC, total_quizzes DESC);

-- FRIEND QUIZ CHALLENGES TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_friend_challenges_code_active ON friend_quiz_challenges(invite_code, expires_at);
CREATE INDEX IF NOT EXISTS idx_friend_challenges_creator_created ON friend_quiz_challenges(creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_friend_challenges_opponent_created ON friend_quiz_challenges(opponent_id, created_at DESC) WHERE opponent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_friend_challenges_expired ON friend_quiz_challenges(expires_at);

-- LIVE BATTLE SESSIONS TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_battle_sessions_player_a ON live_battle_sessions(player_a_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_battle_sessions_player_b ON live_battle_sessions(player_b_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_battle_sessions_winner ON live_battle_sessions(winner_user_id, created_at DESC) WHERE winner_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_battle_sessions_category_mode ON live_battle_sessions(category_id, mode, created_at DESC);

-- USER QUESTION MISTAKES TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_mistakes_user_category_recent ON user_question_mistakes(user_id, category_id, last_wrong_at DESC);
CREATE INDEX IF NOT EXISTS idx_mistakes_user_count ON user_question_mistakes(user_id, wrong_count DESC);

-- USER QUEST CLAIMS TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_quest_claims_user_quest_period ON user_quest_claims(user_id, quest_id, period_key);
CREATE INDEX IF NOT EXISTS idx_quest_claims_user_recent ON user_quest_claims(user_id, claimed_at DESC);

-- USER SHOP INVENTORY TABLE INDEXES  
CREATE INDEX IF NOT EXISTS idx_shop_inventory_user ON user_shop_inventory(user_id);

-- REFRESH TOKENS TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expired ON refresh_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active ON refresh_tokens(user_id, expires_at DESC);

-- ANONYMOUS QUIZ USAGE TABLE INDEXES
CREATE INDEX IF NOT EXISTS idx_anonymous_usage_updated ON anonymous_quiz_usage(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_anonymous_usage_count ON anonymous_quiz_usage(completed_quizzes DESC);