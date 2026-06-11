/**
 * Edge case and resilience tests.
 * Requires PostgreSQL + Redis: RUN_INTEGRATION_TESTS=true npm test
 */

import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app';
import { connectRedis, redisClient } from '../src/config/redis';
import { query } from '../src/config/database';
import { cleanDatabase, createTestCategory, createTestQuestion, setupTestDb } from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('Edge cases', () => {
  beforeAll(async () => {
    await setupTestDb();
    if (!redisClient.isOpen) {
      await connectRedis();
    }
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  it('returns X-Request-ID on every response', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('returns custom X-Request-ID when provided', async () => {
    const customId = 'test-request-id-12345';
    const res = await request(app).get('/health').set('X-Request-ID', customId);
    expect(res.headers['x-request-id']).toBe(customId);
  });

  it('exposes prometheus metrics after requests', async () => {
    await request(app).get('/health');
    const metrics = await request(app).get('/metrics');
    expect(metrics.status).toBe(200);
    expect(metrics.text).toContain('http_requests_total');
    expect(metrics.text).toContain('process_uptime_seconds');
  });

  it('rejects duplicate email on register', async () => {
    const email = `dup-${Date.now()}@example.com`;
    await request(app)
      .post('/v1/auth/register')
      .send({ name: 'A', email, password: 'password123' });
    const res = await request(app)
      .post('/v1/auth/register')
      .send({ name: 'B', email, password: 'password456' });
    expect(res.status).toBe(409);
  });

  it('rejects quiz submit with invalid question id', async () => {
    const email = `badq-${Date.now()}@example.com`;
    const reg = await request(app)
      .post('/v1/auth/register')
      .send({ name: 'User', email, password: 'password123' });
    const token = reg.body.accessToken as string;
    const category = await createTestCategory();

    const res = await request(app)
      .post('/v1/quiz/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({
        categoryId: category.id,
        timeTakenSeconds: 5,
        answers: [{ questionId: '00000000-0000-4000-8000-000000000099', selectedOption: 'A' }],
      });
    expect(res.status).toBe(400);
  });

  it('handles concurrent shop purchases without double-spend', async () => {
    const email = `conc-${Date.now()}@example.com`;
    const reg = await request(app)
      .post('/v1/auth/register')
      .send({ name: 'User', email, password: 'password123' });
    const token = reg.body.accessToken as string;
    const userId = reg.body.user.id as string;
    await query('UPDATE users SET gems = 20 WHERE id = $1', [userId]);

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/v1/profile/me/shop/purchase')
        .set('Authorization', `Bearer ${token}`)
        .send({ itemId: 'fifty_fifty' }),
      request(app)
        .post('/v1/profile/me/shop/purchase')
        .set('Authorization', `Bearer ${token}`)
        .send({ itemId: 'fifty_fifty' }),
    ]);

    const successes = [r1, r2].filter((r) => r.status === 200).length;
    const failures = [r1, r2].filter((r) => r.status === 402).length;
    expect(successes + failures).toBe(2);
    expect(successes).toBeLessThanOrEqual(1);

    const gemsRow = await query('SELECT gems FROM users WHERE id = $1', [userId]);
    expect(Number(gemsRow.rows[0]?.gems)).toBeGreaterThanOrEqual(0);
  });

  it('practice mistakes cap respects limit', async () => {
    const email = `mist-${Date.now()}@example.com`;
    const reg = await request(app)
      .post('/v1/auth/register')
      .send({ name: 'User', email, password: 'password123' });
    const token = reg.body.accessToken as string;
    const category = await createTestCategory();

    for (let i = 0; i < 3; i++) {
      const q = await createTestQuestion(category.id, {
        difficulty: 'easy',
        correctOption: 'A',
        question: `Q${i}`,
      });
      await request(app)
        .post('/v1/quiz/submit')
        .set('Authorization', `Bearer ${token}`)
        .send({
          categoryId: category.id,
          timeTakenSeconds: 5,
          practiceReview: true,
          answers: [{ questionId: q.id, selectedOption: 'B' }],
        });
    }

    const res = await request(app)
      .get('/v1/quiz/practice-mistakes?limit=2')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.questions.length).toBeLessThanOrEqual(2);
  });
});
