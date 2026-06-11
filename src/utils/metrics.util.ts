/**
 * In-memory application metrics for Prometheus scraping and ops dashboards.
 */

type LabelMap = Record<string, string>;

function labelKey(labels: LabelMap): string {
  const parts = Object.keys(labels)
    .sort()
    .map((k) => `${k}="${labels[k]}"`);
  return parts.length ? `{${parts.join(',')}}` : '';
}

class Counter {
  private values = new Map<string, number>();

  inc(labels: LabelMap = {}, amount = 1): void {
    const key = labelKey(labels);
    this.values.set(key, (this.values.get(key) ?? 0) + amount);
  }

  render(name: string, help: string): string[] {
    const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} counter`];
    if (this.values.size === 0) {
      lines.push(`${name} 0`);
      return lines;
    }
    for (const [key, value] of this.values.entries()) {
      lines.push(`${name}${key} ${value}`);
    }
    return lines;
  }
}

class Histogram {
  private buckets: number[];
  private counts = new Map<string, number[]>();
  private sums = new Map<string, number>();
  private totals = new Map<string, number>();

  constructor(buckets: number[]) {
    this.buckets = [...buckets].sort((a, b) => a - b);
  }

  observe(labels: LabelMap, value: number): void {
    const key = labelKey(labels);
    if (!this.counts.has(key)) {
      this.counts.set(key, new Array(this.buckets.length).fill(0));
      this.sums.set(key, 0);
      this.totals.set(key, 0);
    }
    const bucketCounts = this.counts.get(key)!;
    for (let i = 0; i < this.buckets.length; i++) {
      if (value <= this.buckets[i]) {
        bucketCounts[i] += 1;
      }
    }
    this.sums.set(key, (this.sums.get(key) ?? 0) + value);
    this.totals.set(key, (this.totals.get(key) ?? 0) + 1);
  }

  render(name: string, help: string): string[] {
    const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} histogram`];
    if (this.counts.size === 0) {
      lines.push(`${name}_count 0`);
      return lines;
    }
    for (const [key, bucketCounts] of this.counts.entries()) {
      let cumulative = 0;
      for (let i = 0; i < this.buckets.length; i++) {
        cumulative += bucketCounts[i];
        const suffix = key
          ? `${key.slice(0, -1)},le="${this.buckets[i]}"}`
          : `{le="${this.buckets[i]}"}`;
        lines.push(`${name}_bucket${suffix} ${cumulative}`);
      }
      const infSuffix = key ? `${key.slice(0, -1)},le="+Inf"}` : '{le="+Inf"}';
      lines.push(`${name}_bucket${infSuffix} ${this.totals.get(key) ?? 0}`);
      lines.push(`${name}_sum${key} ${this.sums.get(key) ?? 0}`);
      lines.push(`${name}_count${key} ${this.totals.get(key) ?? 0}`);
    }
    return lines;
  }
}

export const metrics = {
  httpRequestsTotal: new Counter(),
  httpErrorsTotal: new Counter(),
  httpRequestDurationMs: new Histogram([50, 100, 250, 500, 1000, 2500, 5000]),
  startedAt: Date.now(),
};

export function recordHttpRequest(method: string, route: string, statusCode: number, durationMs: number): void {
  const labels = { method, route, status: String(statusCode) };
  metrics.httpRequestsTotal.inc(labels);
  metrics.httpRequestDurationMs.observe({ method, route }, durationMs);
  if (statusCode >= 500) {
    metrics.httpErrorsTotal.inc({ method, route, type: 'server' });
  } else if (statusCode >= 400) {
    metrics.httpErrorsTotal.inc({ method, route, type: 'client' });
  }
}

/** Normalize dynamic URL paths for stable metric labels. */
export function normalizeRoutePath(url: string): string {
  const path = url.split('?')[0] ?? url;
  return path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/[A-Z0-9]{6,12}/g, '/:code');
}

export function renderPrometheusMetrics(poolStats?: {
  total: number;
  idle: number;
  waiting: number;
}): string {
  const lines: string[] = [
    ...metrics.httpRequestsTotal.render('http_requests_total', 'Total HTTP requests'),
    ...metrics.httpErrorsTotal.render('http_errors_total', 'Total HTTP error responses'),
    ...metrics.httpRequestDurationMs.render('http_request_duration_ms', 'HTTP request duration in milliseconds'),
    `# HELP process_uptime_seconds Process uptime`,
    `# TYPE process_uptime_seconds gauge`,
    `process_uptime_seconds ${Math.floor((Date.now() - metrics.startedAt) / 1000)}`,
    `# HELP process_memory_rss_bytes Resident set size`,
    `# TYPE process_memory_rss_bytes gauge`,
    `process_memory_rss_bytes ${process.memoryUsage().rss}`,
    `# HELP nodejs_heap_used_bytes Node.js heap used`,
    `# TYPE nodejs_heap_used_bytes gauge`,
    `nodejs_heap_used_bytes ${process.memoryUsage().heapUsed}`,
  ];

  if (poolStats) {
    lines.push(
      `# HELP db_pool_total Total database pool connections`,
      `# TYPE db_pool_total gauge`,
      `db_pool_total ${poolStats.total}`,
      `# HELP db_pool_idle Idle database pool connections`,
      `# TYPE db_pool_idle gauge`,
      `db_pool_idle ${poolStats.idle}`,
      `# HELP db_pool_waiting Waiting database pool clients`,
      `# TYPE db_pool_waiting gauge`,
      `db_pool_waiting ${poolStats.waiting}`
    );
  }

  return `${lines.join('\n')}\n`;
}
