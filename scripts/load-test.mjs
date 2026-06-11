/**
 * Lightweight load test for health and battle stats endpoints.
 *
 * Usage:
 *   node scripts/load-test.mjs
 *   LOAD_TEST_URL=http://localhost:5000 CONCURRENCY=100 DURATION_SEC=15 node scripts/load-test.mjs
 */

const BASE_URL = (process.env.LOAD_TEST_URL || 'http://localhost:5000').replace(/\/$/, '');
const CONCURRENCY = Math.max(1, parseInt(process.env.CONCURRENCY || '50', 10));
const DURATION_SEC = Math.max(1, parseInt(process.env.DURATION_SEC || '10', 10));
const ENDPOINTS = (process.env.LOAD_TEST_PATHS || '/health,/v1/battle/stats').split(',');

const results = {
  total: 0,
  success: 0,
  errors: 0,
  latencies: [],
  statusCodes: new Map(),
};

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

async function hit(path) {
  const url = `${BASE_URL}${path.trim()}`;
  const start = performance.now();
  try {
    const res = await fetch(url);
    const ms = performance.now() - start;
    results.total += 1;
    results.latencies.push(ms);
    results.statusCodes.set(res.status, (results.statusCodes.get(res.status) || 0) + 1);
    if (res.ok) {
      results.success += 1;
    } else {
      results.errors += 1;
    }
  } catch {
    results.total += 1;
    results.errors += 1;
    results.latencies.push(performance.now() - start);
  }
}

async function worker(deadline) {
  while (Date.now() < deadline) {
    const path = ENDPOINTS[Math.floor(Math.random() * ENDPOINTS.length)];
    await hit(path);
  }
}

async function main() {
  console.log(`Load test → ${BASE_URL}`);
  console.log(`Concurrency: ${CONCURRENCY}, Duration: ${DURATION_SEC}s, Paths: ${ENDPOINTS.join(', ')}`);

  const deadline = Date.now() + DURATION_SEC * 1000;
  const workers = Array.from({ length: CONCURRENCY }, () => worker(deadline));
  await Promise.all(workers);

  const sorted = [...results.latencies].sort((a, b) => a - b);
  const rps = (results.total / DURATION_SEC).toFixed(1);
  const errorRate = results.total > 0 ? ((results.errors / results.total) * 100).toFixed(2) : '0.00';

  console.log('\n--- Results ---');
  console.log(`Requests:     ${results.total}`);
  console.log(`Success:      ${results.success}`);
  console.log(`Errors:       ${results.errors} (${errorRate}%)`);
  console.log(`Throughput:   ${rps} req/s`);
  console.log(`Latency p50:  ${percentile(sorted, 50).toFixed(1)} ms`);
  console.log(`Latency p95:  ${percentile(sorted, 95).toFixed(1)} ms`);
  console.log(`Latency p99:  ${percentile(sorted, 99).toFixed(1)} ms`);
  console.log('Status codes:', Object.fromEntries(results.statusCodes));

  const p95 = percentile(sorted, 95);
  const pass = results.errors / Math.max(results.total, 1) < 0.01 && p95 < 500;
  if (!pass) {
    console.error('\nLoad test FAILED thresholds (error rate >= 1% or p95 >= 500ms)');
    process.exit(1);
  }
  console.log('\nLoad test PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
