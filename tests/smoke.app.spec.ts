import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../src/app';

describe('HTTP smoke', () => {
  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).toHaveProperty('uptime');
    expect(res.body).toHaveProperty('version');
  });

  it('unknown route returns 404', async () => {
    const res = await request(app).get('/v1/does-not-exist');
    expect(res.status).toBe(404);
  });

  it('GET /v1/battle/stats returns online count', async () => {
    const res = await request(app).get('/v1/battle/stats');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('onlineInBattle');
    expect(typeof res.body.onlineInBattle).toBe('number');
  });

  it('GET /metrics returns prometheus format', async () => {
    await request(app).get('/health');
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('http_requests_total');
    expect(res.text).toContain('process_uptime_seconds');
  });

  it('GET /v1/config/study-goals returns goals', async () => {
    const res = await request(app).get('/v1/config/study-goals');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});
