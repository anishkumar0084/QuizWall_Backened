import { describe, expect, it } from 'vitest';
import {
  metrics,
  normalizeRoutePath,
  recordHttpRequest,
  renderPrometheusMetrics,
} from '../src/utils/metrics.util';

describe('metrics.util', () => {
  it('normalizes UUID paths in routes', () => {
    expect(normalizeRoutePath('/v1/users/550e8400-e29b-41d4-a716-446655440000')).toBe('/v1/users/:id');
  });

  it('records HTTP requests and renders prometheus output', () => {
    recordHttpRequest('GET', '/health', 200, 42);
    recordHttpRequest('GET', '/health', 500, 1200);

    const output = renderPrometheusMetrics({ total: 5, idle: 3, waiting: 0 });
    expect(output).toContain('http_requests_total');
    expect(output).toContain('http_request_duration_ms');
    expect(output).toContain('db_pool_total 5');
    expect(output).toContain('process_uptime_seconds');
    expect(metrics.httpRequestsTotal).toBeDefined();
  });
});
