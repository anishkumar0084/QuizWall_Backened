/**
 * Integration tests for quizService (QuizService class).
 * Requires PostgreSQL + Redis: RUN_INTEGRATION_TESTS=true npm test
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { quizService } from '../src/modules/quiz/quiz.service';
import { redisClient } from '../src/config/redis';
import { connectRedis } from '../src/config/redis';
import { query } from '../src/config/database';
import {
  cleanDatabase,
  createTestUser,
  createTestCategory,
  createTestQuestion,
  setupTestDb,
} from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('QuizService', () => {
  beforeAll(async () => {
    await setupTestDb();
    if (!redisClient.isOpen) {
      await connectRedis();
    }
  });

  beforeEach(async () => {
    await cleanDatabase();
    const keys = await redisClient.keys('quiz:*');
    if (keys.length > 0) {
      await redisClient.del(keys);
    }
  });

  describe('getQuestions', () => {
    it('returns questions for a valid category', async () => {
      const category = await createTestCategory();
      await createTestQuestion(category.id, { difficulty: 'easy' });
      await createTestQuestion(category.id, { difficulty: 'easy' });

      const questions = await quizService.getQuestions(category.id, 'easy', 5);

      expect(questions.length).toBe(2);
      expect(questions[0]).toHaveProperty('id');
      expect(questions[0]).toHaveProperty('question');
      expect(questions[0]).not.toHaveProperty('correctOption');
    });

    it('throws when category does not exist and AI cannot fill', async () => {
      const fakeId = '00000000-0000-4000-8000-000000000001';
      await expect(quizService.getQuestions(fakeId, 'easy', 5)).rejects.toThrow('Category not found');
    });
  });

  describe('submitQuiz', () => {
    it('calculates score for correct and wrong answers', async () => {
      const user = await createTestUser();
      const category = await createTestCategory();
      const q1 = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'A' });
      const q2 = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'B' });

      const result = await quizService.submitQuiz(user.id, {
        categoryId: category.id,
        timeTakenSeconds: 20,
        answers: [
          { questionId: q1.id, selectedOption: 'A' },
          { questionId: q2.id, selectedOption: 'A' },
        ],
      });

      expect(result.correctCount).toBe(1);
      expect(result.totalQuestions).toBe(2);
      expect(result.score).toBeGreaterThan(0);
    });

    it('records mistakes for wrong answers', async () => {
      const user = await createTestUser();
      const category = await createTestCategory();
      const q = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'A' });

      await quizService.submitQuiz(user.id, {
        categoryId: category.id,
        timeTakenSeconds: 10,
        answers: [{ questionId: q.id, selectedOption: 'B' }],
      });

      const mistakes = await query(
        'SELECT * FROM user_question_mistakes WHERE user_id = $1 AND question_id = $2',
        [user.id, q.id]
      );
      expect(mistakes.rows.length).toBe(1);
    });

    it('rejects empty answers', async () => {
      const user = await createTestUser();
      const category = await createTestCategory();

      await expect(
        quizService.submitQuiz(user.id, {
          categoryId: category.id,
          timeTakenSeconds: 5,
          answers: [],
        })
      ).rejects.toThrow('No answers');
    });
  });

  describe('getHistory', () => {
    it('returns paginated quiz history', async () => {
      const user = await createTestUser();
      const category = await createTestCategory();
      const q = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'A' });

      await quizService.submitQuiz(user.id, {
        categoryId: category.id,
        timeTakenSeconds: 10,
        answers: [{ questionId: q.id, selectedOption: 'A' }],
      });

      const result = await quizService.getHistory(user.id, 1, 10);
      expect(result.items.length).toBeGreaterThanOrEqual(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
    });

    it('caps limit at 100', async () => {
      const user = await createTestUser();
      const result = await quizService.getHistory(user.id, 1, 500);
      expect(result.limit).toBe(100);
    });

    it('normalizes negative page to 1', async () => {
      const user = await createTestUser();
      const result = await quizService.getHistory(user.id, -3, 10);
      expect(result.page).toBe(1);
    });
  });

  describe('getPracticeMistakes', () => {
    it('returns questions the user got wrong', async () => {
      const user = await createTestUser();
      const category = await createTestCategory();
      const q = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'A' });

      await quizService.submitQuiz(user.id, {
        categoryId: category.id,
        timeTakenSeconds: 10,
        answers: [{ questionId: q.id, selectedOption: 'B' }],
      });

      const result = await quizService.getPracticeMistakes(user.id, 10);
      expect(result.mistakeCount).toBeGreaterThanOrEqual(1);
      expect(result.questions.length).toBeGreaterThanOrEqual(1);
    });

    it('returns empty when no mistakes', async () => {
      const user = await createTestUser();
      const result = await quizService.getPracticeMistakes(user.id, 10);
      expect(result.questions).toHaveLength(0);
    });
  });

  describe('getDailyChallengeStatus', () => {
    it('returns not completed for new user', async () => {
      const user = await createTestUser();
      const status = await quizService.getDailyChallengeStatus(user.id);
      expect(status.alreadyCompleted).toBe(false);
    });
  });
});
