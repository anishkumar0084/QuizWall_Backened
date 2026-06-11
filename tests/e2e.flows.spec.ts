/**
 * End-to-end HTTP flow tests.
 * Requires PostgreSQL + Redis: RUN_INTEGRATION_TESTS=true npm test
 */

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app';
import { connectRedis } from '../src/config/redis';
import { query } from '../src/config/database';
import {
  cleanDatabase,
  createTestCategory,
  createTestQuestion,
  setupTestDb,
} from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('E2E user flows', () => {
  beforeAll(async () => {
    await setupTestDb();
    if (!(await import('../src/config/redis')).redisClient.isOpen) {
      await connectRedis();
    }
  });

  afterAll(async () => {
    await cleanDatabase();
  });

  describe('Auth flow', () => {
    it('register → login → profile → logout', async () => {
      const email = `e2e-${Date.now()}@example.com`;
      const password = 'password123';

      const registerRes = await request(app)
        .post('/v1/auth/register')
        .send({ name: 'E2E User', email, password, targetExam: 'neet' });

      expect(registerRes.status).toBe(201);
      expect(registerRes.body.user.email).toBe(email);
      expect(registerRes.body.accessToken).toBeDefined();

      const loginRes = await request(app).post('/v1/auth/login').send({ email, password });
      expect(loginRes.status).toBe(200);
      const { accessToken, refreshToken } = loginRes.body;

      const profileRes = await request(app)
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(profileRes.status).toBe(200);
      expect(profileRes.body.email).toBe(email);

      const logoutRes = await request(app)
        .post('/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ refreshToken });
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.success).toBe(true);
    });

    it('rejects protected route without token', async () => {
      const res = await request(app).get('/v1/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('Quiz flow', () => {
    it('get questions → submit quiz → view history', async () => {
      const email = `quiz-e2e-${Date.now()}@example.com`;
      const registerRes = await request(app)
        .post('/v1/auth/register')
        .send({ name: 'Quiz User', email, password: 'password123' });
      const token = registerRes.body.accessToken as string;
      const userId = registerRes.body.user.id as string;

      const category = await createTestCategory({ goalSlug: 'general' });
      const q1 = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'A' });
      const q2 = await createTestQuestion(category.id, { difficulty: 'easy', correctOption: 'B' });

      const questionsRes = await request(app)
        .get(`/v1/quiz/questions?categoryId=${category.id}&difficulty=easy`)
        .set('Authorization', `Bearer ${token}`);
      expect(questionsRes.status).toBe(200);
      expect(Array.isArray(questionsRes.body)).toBe(true);
      expect(questionsRes.body.length).toBeGreaterThan(0);

      const submitRes = await request(app)
        .post('/v1/quiz/submit')
        .set('Authorization', `Bearer ${token}`)
        .send({
          categoryId: category.id,
          timeTakenSeconds: 30,
          answers: [
            { questionId: q1.id, selectedOption: 'A' },
            { questionId: q2.id, selectedOption: 'C' },
          ],
        });
      expect(submitRes.status).toBe(200);
      expect(submitRes.body.correctCount).toBe(1);
      expect(submitRes.body.totalQuestions).toBe(2);

      const historyRes = await request(app)
        .get('/v1/quiz/history?page=1&limit=10')
        .set('Authorization', `Bearer ${token}`);
      expect(historyRes.status).toBe(200);
      expect(historyRes.body.items.length).toBeGreaterThanOrEqual(1);

      const scoreRow = await query('SELECT total_score FROM users WHERE id = $1', [userId]);
      expect(Number(scoreRow.rows[0]?.total_score ?? 0)).toBeGreaterThan(0);
    });
  });

  describe('Shop flow', () => {
    it('purchase power-up with gems', async () => {
      const email = `shop-e2e-${Date.now()}@example.com`;
      const registerRes = await request(app)
        .post('/v1/auth/register')
        .send({ name: 'Shop User', email, password: 'password123' });
      const token = registerRes.body.accessToken as string;
      const userId = registerRes.body.user.id as string;

      await query('UPDATE users SET gems = 100 WHERE id = $1', [userId]);

      const purchaseRes = await request(app)
        .post('/v1/profile/me/shop/purchase')
        .set('Authorization', `Bearer ${token}`)
        .send({ itemId: 'fifty_fifty' });
      expect(purchaseRes.status).toBe(200);
      expect(purchaseRes.body.gems).toBeLessThan(100);
      expect(purchaseRes.body.inventory.fiftyFifty).toBeGreaterThanOrEqual(1);

      const consumeRes = await request(app)
        .post('/v1/profile/me/shop/consume')
        .set('Authorization', `Bearer ${token}`)
        .send({ itemId: 'fifty_fifty' });
      expect(consumeRes.status).toBe(200);
      expect(consumeRes.body.inventory.fiftyFifty).toBe(0);
    });

    it('rejects purchase with insufficient gems', async () => {
      const email = `poor-e2e-${Date.now()}@example.com`;
      const registerRes = await request(app)
        .post('/v1/auth/register')
        .send({ name: 'Poor User', email, password: 'password123' });
      const token = registerRes.body.accessToken as string;

      const res = await request(app)
        .post('/v1/profile/me/shop/purchase')
        .set('Authorization', `Bearer ${token}`)
        .send({ itemId: 'fifty_fifty' });
      expect(res.status).toBe(402);
    });
  });

  describe('Leaderboard flow', () => {
    it('returns rank after quiz score', async () => {
      const email = `lb-e2e-${Date.now()}@example.com`;
      const registerRes = await request(app)
        .post('/v1/auth/register')
        .send({ name: 'LB User', email, password: 'password123', targetExam: 'neet' });
      const token = registerRes.body.accessToken as string;
      const userId = registerRes.body.user.id as string;

      await query(
        'UPDATE leaderboard SET total_score = 500 WHERE user_id = $1',
        [userId]
      );

      const lbRes = await request(app)
        .get('/v1/leaderboard?limit=10')
        .set('Authorization', `Bearer ${token}`);
      expect(lbRes.status).toBe(200);
      expect(Array.isArray(lbRes.body)).toBe(true);

      const rankRes = await request(app)
        .get('/v1/leaderboard/my-rank')
        .set('Authorization', `Bearer ${token}`);
      expect(rankRes.status).toBe(200);
      expect(rankRes.body.ranked).toBe(true);
      expect(rankRes.body.myEntry.score).toBe(500);
    });
  });
});
