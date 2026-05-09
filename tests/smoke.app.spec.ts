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
});
