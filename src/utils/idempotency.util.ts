import { IncomingHttpHeaders } from 'http';
import { config } from '../config/env';
import { getCache, setCache } from './cache.util';

/**
 * Optional header: Idempotency-Key (8–128 safe chars). Replays return the same JSON body from Redis.
 */
export function normalizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const t = raw.trim();
  if (t.length < 8) {
    return null;
  }
  const safe = t.replace(/[^a-zA-Z0-9_-]/g, '');
  if (safe.length < 8) {
    return null;
  }
  return safe.slice(0, 128);
}

export function idempotencyHeader(req: { headers: IncomingHttpHeaders }): string | null {
  const raw = req.headers['idempotency-key'] ?? req.headers['x-idempotency-key'];
  const first = Array.isArray(raw) ? raw[0] : raw;
  return normalizeIdempotencyKey(first);
}

export async function readIdempotentJson<T>(prefix: string, identity: string, key: string): Promise<T | null> {
  return getCache<T>(`${prefix}:${identity}:${key}`);
}

export async function writeIdempotentJson<T>(prefix: string, identity: string, key: string, body: T): Promise<void> {
  await setCache(`${prefix}:${identity}:${key}`, body, config.IDEMPOTENCY_TTL_SECONDS);
}
