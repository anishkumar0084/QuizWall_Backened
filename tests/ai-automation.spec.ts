/**
 * AI Automation Integration Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { pool } from '../src/config/database';
import { getQuestsOverview, claimQuestReward } from '../src/modules/quests/quests.service';
import { adminService } from '../src/modules/admin/admin.service';
import { quizService } from '../src/modules/quiz/quiz.service';
import { setupTestDb } from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('AI Automation & Dopamine Engagement Service', () => {
  let userId: string;
  let categoryId: string;
  let questionId: string;

  beforeEach(async () => {
    await setupTestDb();

    // 1. Create a test user
    const userRes = await pool.query(
      `INSERT INTO users (name, email, password_hash, target_exam, current_streak)
       VALUES ('Aarav Sharma', 'aarav@example.com', 'hashedpassword', 'neet', 5)
       RETURNING id`
    );
    userId = userRes.rows[0].id;

    // 2. Create a test category
    const catRes = await pool.query(
      `INSERT INTO categories (name, goal_slug)
       VALUES ('Biology', 'neet')
       RETURNING id`
    );
    categoryId = catRes.rows[0].id;

    // 3. Create a test question
    const qRes = await pool.query(
      `INSERT INTO questions (category_id, question, option_a, option_b, option_c, option_d, correct_option)
       VALUES ($1, 'What is cell?', 'A unit', 'B unit', 'C unit', 'D unit', 'A')
       RETURNING id`,
      [categoryId]
    );
    questionId = qRes.rows[0].id;
  });

  describe('AI-Driven Dynamic Quests & Caching', () => {
    it('should generate personalized AI quests and include them in the overview', async () => {
      const overview = await getQuestsOverview(userId);

      // Verify that the overview contains AI quests (either generated or fallback)
      const aiQuests = overview.quests.filter((q) => q.id.startsWith('ai_quest_') || q.id.startsWith('ai_quest_fallback_'));
      expect(aiQuests.length).toBeGreaterThanOrEqual(2);
      expect(aiQuests[0].completed).toBe(false);
      expect(aiQuests[0].claimed).toBe(false);
    });

    it('should update quest progress when user completes tasks', async () => {
      // Simulate completing a daily challenge (active session marker required)
      await pool.query(
        `INSERT INTO quiz_sessions (user_id, category_id, total_questions, correct_answers, score, is_daily_challenge)
         VALUES ($1, $2, 1, 1, 10, true)`,
        [userId, categoryId]
      );

      const overview = await getQuestsOverview(userId);
      const dailySpotlight = overview.quests.find((q) => q.id.includes('daily_challenge_once') || q.id.includes('fallback_1'));
      expect(dailySpotlight).toBeDefined();
      if (dailySpotlight) {
        expect(dailySpotlight.current).toBeGreaterThanOrEqual(1);
        expect(dailySpotlight.completed).toBe(true);
      }
    });
  });

  describe('Variable Reward Dopamine Chests', () => {
    it('should grant quest rewards, support multipliers, and return a custom Hinglish/English congrats message', async () => {
      // 1. Simulate completing a quest
      await pool.query(
        `INSERT INTO quiz_sessions (user_id, category_id, total_questions, correct_answers, score, is_daily_challenge)
         VALUES ($1, $2, 1, 1, 10, true)`,
        [userId, categoryId]
      );

      // 2. Fetch quests to ensure it is marked completed
      const overview = await getQuestsOverview(userId);
      const quest = overview.quests.find((q) => q.id.includes('daily_challenge_once') || q.id.includes('fallback_1'));
      expect(quest).toBeDefined();
      expect(quest!.completed).toBe(true);

      // 3. Claim the reward
      const claimResult = await claimQuestReward(userId, quest!.id);
      expect(claimResult.gemsGranted).toBeGreaterThanOrEqual(quest!.rewardGems);
      expect(claimResult.xpGranted).toBeGreaterThanOrEqual(quest!.rewardXp);
      expect(claimResult.dopamineMessage).toBeDefined();
      expect(typeof claimResult.dopamineMessage).toBe('string');
      expect(claimResult.dopamineMessage.length).toBeGreaterThan(0);
    });
  });

  describe('Autonomous Administration & Auto-Moderation', () => {
    it('should automatically archive reported questions when unresolved reports count is 3 or more', async () => {
      // 1. Insert 3 reports for the question
      await pool.query(
        `INSERT INTO question_reports (question_id, user_id, reason)
         VALUES 
           ($1, $2, 'Wrong answer option A'),
           ($1, $2, 'Explanation is missing'),
           ($1, $2, 'Typo in title')`,
        [questionId, userId]
      );

      // Verify question is active initially
      const initQ = await pool.query('SELECT is_active FROM questions WHERE id = $1', [questionId]);
      expect(initQ.rows[0].is_active).toBe(true);

      // 2. Trigger autonomous administration sync
      const result = await adminService.autonomousSync();
      expect(result.success).toBe(true);
      expect(result.archivedQuestions).toContain(questionId);

      // 3. Verify question is now archived (is_active = false)
      const afterQ = await pool.query('SELECT is_active FROM questions WHERE id = $1', [questionId]);
      expect(afterQ.rows[0].is_active).toBe(false);

      // 4. Verify reports are marked resolved
      const reports = await pool.query('SELECT resolved FROM question_reports WHERE question_id = $1', [questionId]);
      expect(reports.rows.every((r) => r.resolved)).toBe(true);
    });

    it('should identify trending categories and update remote configs accordingly', async () => {
      // 1. Simulate recent quiz sessions in the category
      await pool.query(
        `INSERT INTO quiz_sessions (user_id, category_id, total_questions, correct_answers, score, is_daily_challenge, completed_at)
         VALUES 
           ($1, $2, 10, 8, 80, false, NOW()),
           ($1, $2, 10, 9, 90, false, NOW())`,
         [userId, categoryId]
      );

      // 2. Trigger autonomous admin sync
      const result = await adminService.autonomousSync();
      expect(result.success).toBe(true);
      expect(result.trendingCategoryName).toBe('Biology');
      expect(result.updatedBanner).toBe(true);

      // 3. Check database config reflects the optimized trending category banner
      const configRes = await pool.query('SELECT announcement_title, announcement_body FROM app_remote_config WHERE id = 1');
      expect(configRes.rows[0].announcement_title).toContain('Biology');
    });
  });
});
