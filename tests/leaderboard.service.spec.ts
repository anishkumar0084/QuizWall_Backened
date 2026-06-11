/**
 * Integration tests for leaderboardService (LeaderboardService class).
 * Requires PostgreSQL + Redis: RUN_INTEGRATION_TESTS=true npm test
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { leaderboardService } from '../src/modules/leaderboard/leaderboard.service';
import { connectRedis, redisClient } from '../src/config/redis';
import { query } from '../src/config/database';
import {
  cleanDatabase,
  createTestUser,
  setupTestDb,
} from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('LeaderboardService', () => {
  beforeAll(async () => {
    await setupTestDb();
    if (!redisClient.isOpen) {
      await connectRedis();
    }
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('getGlobal', () => {
    it('returns users sorted by score within study goal', async () => {
      const u1 = await createTestUser({ targetExam: 'neet', totalScore: 0 });
      const u2 = await createTestUser({ targetExam: 'neet', totalScore: 0 });
      const u3 = await createTestUser({ targetExam: 'neet', totalScore: 0 });

      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [1000, u1.id]);
      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [500, u2.id]);
      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [750, u3.id]);

      const rows = await leaderboardService.getGlobal(10, u3.id, 'neet');

      expect(rows.length).toBe(3);
      expect(rows[0].rank).toBe(1);
      expect(rows[0].score).toBe(1000);
      expect(rows[1].score).toBe(750);
      expect(rows[2].score).toBe(500);
    });

    it('filters by study goal', async () => {
      const neetUser = await createTestUser({ targetExam: 'neet' });
      const jeeUser = await createTestUser({ targetExam: 'jee' });

      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [900, neetUser.id]);
      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [2000, jeeUser.id]);

      const neetBoard = await leaderboardService.getGlobal(10, undefined, 'neet');
      expect(neetBoard.every((r) => r.score <= 900 || r.name)).toBe(true);
      expect(neetBoard.some((r) => r.score === 900)).toBe(true);
      expect(neetBoard.some((r) => r.score === 2000)).toBe(false);
    });
  });

  describe('getMyRank', () => {
    it('returns rank for user with score', async () => {
      const u1 = await createTestUser({ targetExam: 'general' });
      const u2 = await createTestUser({ targetExam: 'general' });

      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [100, u1.id]);
      await query('UPDATE leaderboard SET total_score = $1 WHERE user_id = $2', [50, u2.id]);

      const rank = await leaderboardService.getMyRank(u1.id, 'general');
      expect(rank.ranked).toBe(true);
      if (rank.ranked) {
        expect(rank.myEntry.rank).toBe(1);
        expect(rank.myEntry.score).toBe(100);
      }
    });

    it('returns ranked false when user has no leaderboard row', async () => {
      const user = await createTestUser({ targetExam: 'general' });
      await query('DELETE FROM leaderboard WHERE user_id = $1', [user.id]);

      const rank = await leaderboardService.getMyRank(user.id, 'general');
      expect(rank.ranked).toBe(false);
    });
  });

  describe('updateLeaderboard', () => {
    it('adds session score to total', async () => {
      const user = await createTestUser();
      await query('UPDATE leaderboard SET total_score = 100 WHERE user_id = $1', [user.id]);

      await leaderboardService.updateLeaderboard(user.id, 50);

      const row = await query('SELECT total_score, total_quizzes FROM leaderboard WHERE user_id = $1', [
        user.id,
      ]);
      expect(Number(row.rows[0]?.total_score)).toBe(150);
      expect(Number(row.rows[0]?.total_quizzes)).toBe(1);
    });
  });

  describe('addBonusScore', () => {
    it('adds bonus points without incrementing quiz count', async () => {
      const user = await createTestUser();
      await query('UPDATE leaderboard SET total_score = 10, total_quizzes = 2 WHERE user_id = $1', [
        user.id,
      ]);

      await leaderboardService.addBonusScore(user.id, 25);

      const row = await query('SELECT total_score, total_quizzes FROM leaderboard WHERE user_id = $1', [
        user.id,
      ]);
      expect(Number(row.rows[0]?.total_score)).toBe(35);
      expect(Number(row.rows[0]?.total_quizzes)).toBe(2);
    });
  });
});
