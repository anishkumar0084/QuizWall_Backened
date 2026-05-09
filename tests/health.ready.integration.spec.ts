import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app';

describe.skipIf(process.env.CI !== 'true')('GET /health/ready (CI + Postgres + Redis)', () => {
  beforeAll(async () => {
    const { connectRedis, redisClient } = await import('../src/config/redis');
    const { testDbConnection } = await import('../src/config/database');
    await testDbConnection();
    if (!redisClient.isOpen) {
      await connectRedis();
    }
  });

  it('returns 200 when dependencies are up', async () => {
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.database).toBe('ok');
    expect(res.body.redis).toBe('ok');
  });
});
