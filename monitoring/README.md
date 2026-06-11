# Monitoring

## Prometheus metrics

The backend exposes Prometheus-compatible metrics at:

```
GET /metrics
```

Metrics include:
- `http_requests_total` — request count by method, route, status
- `http_request_duration_ms` — latency histogram
- `http_errors_total` — 4xx/5xx counts
- `process_uptime_seconds`, `process_memory_rss_bytes`, `nodejs_heap_used_bytes`
- `db_pool_total`, `db_pool_idle`, `db_pool_waiting`

### Local scrape (optional)

```bash
docker run -p 9090:9090 \
  -v ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml \
  prom/prometheus
```

Open Grafana at `http://localhost:9090` and query `http_requests_total`.

## Load testing

With the API running:

```bash
npm run test:load
# or
LOAD_TEST_URL=http://localhost:5000 CONCURRENCY=100 DURATION_SEC=15 npm run test:load
```

Pass criteria: error rate < 1%, p95 latency < 500ms.

## Integration tests

Requires PostgreSQL + Redis (see `.env.test`):

```bash
npm run docker:db
npm run migrate
npm run test:integration
```

Unit/smoke tests (no database):

```bash
npm test
```
