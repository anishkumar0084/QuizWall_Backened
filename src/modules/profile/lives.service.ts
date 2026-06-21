import type { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { remoteConfigService } from '../config/remote-config.service';
import { HttpError } from '../../utils/httpError';

export type LivesSnapshot = {
  current: number;
  max: number;
  nextRefillAt: string | null;
};

function iso(d: Date | null): string | null {
  if (!d || Number.isNaN(d.getTime())) {
    return null;
  }
  return d.toISOString();
}

function nextBoundaryAfter(cursorMs: number, slots: number, refillMs: number): number {
  return cursorMs + slots * refillMs;
}

/**
 * Locked row reconcile: updates `users` and returns canonical snapshot with next refill ETA.
 */
export async function reconcileLivesWithClient(client: PoolClient, userId: string): Promise<LivesSnapshot> {
  const economy = await remoteConfigService.getEffectiveEconomy();
  const LIVES_CAP = economy.livesMax;
  const REFILL_MS = economy.lifeRefillMs;
  const sel = await client.query<{
    lives_current: number | null;
    lives_refill_cursor: Date | null;
  }>(
    `SELECT lives_current, lives_refill_cursor FROM users WHERE id = $1 FOR UPDATE`,
    [userId]
  );
  if (sel.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  let lives = sel.rows[0]!.lives_current;
  if (lives === null || Number.isNaN(Number(lives))) {
    lives = LIVES_CAP;
  }
  lives = Math.max(0, Math.min(LIVES_CAP, Number(lives)));

  let cursor: Date | null = sel.rows[0]!.lives_refill_cursor;

  if (lives >= LIVES_CAP) {
    await client.query(
      `UPDATE users SET lives_current = $2, lives_refill_cursor = NULL, updated_at = NOW() WHERE id = $1`,
      [userId, LIVES_CAP]
    );
    return { current: LIVES_CAP, max: LIVES_CAP, nextRefillAt: null };
  }

  const nowMs = Date.now();
  if (cursor === null) {
    cursor = new Date(nowMs);
  }
  let cursorMs = cursor.getTime();
  const elapsed = Math.max(0, nowMs - cursorMs);
  const slots = Math.floor(elapsed / REFILL_MS);
  if (slots > 0) {
    const add = Math.min(slots, LIVES_CAP - lives);
    if (add > 0) {
      lives += add;
      cursorMs = nextBoundaryAfter(cursorMs, add, REFILL_MS);
      cursor = new Date(cursorMs);
    }
    if (lives >= LIVES_CAP) {
      cursor = null;
      lives = LIVES_CAP;
    }
  }

  await client.query(
    `UPDATE users SET lives_current = $2, lives_refill_cursor = $3, updated_at = NOW() WHERE id = $1`,
    [userId, lives, cursor]
  );

  const next = lives >= LIVES_CAP || cursor === null ? null : new Date(cursor.getTime() + REFILL_MS);
  return {
    current: lives,
    max: LIVES_CAP,
    nextRefillAt: iso(next),
  };
}

/** Reconcile on read (profile, gates). */
export async function reconcileLives(userId: string): Promise<LivesSnapshot> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const snap = await reconcileLivesWithClient(client, userId);
    await client.query('COMMIT');
    return snap;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function assertCanPlayCategoryQuiz(userId: string): Promise<void> {
  const snap = await reconcileLives(userId);
  if (snap.current < 1) {
    throw new HttpError(
      403,
      'No hearts left. Wait for a refill or come back later.',
      undefined,
      'INSUFFICIENT_LIVES'
    );
  }
}

/** After a heart-consuming quiz session (not daily / not practice mistakes). */
export async function consumeOneLifeAfterQuiz(userId: string): Promise<void> {
  const economy = await remoteConfigService.getEffectiveEconomy();
  const LIVES_CAP = economy.livesMax;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await reconcileLivesWithClient(client, userId);
    const curRow = await client.query<{ lives_current: number; c: Date | null }>(
      `SELECT lives_current, lives_refill_cursor AS c FROM users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    const row = curRow.rows[0]!;
    const lives = Math.max(0, Math.min(LIVES_CAP, Number(row.lives_current)));
    const nl = Math.max(0, lives - 1);
    let cursor: Date | null = row.c;
    if (nl < LIVES_CAP && cursor === null) {
      cursor = new Date();
    }
    await client.query(
      `UPDATE users SET lives_current = $2, lives_refill_cursor = $3, updated_at = NOW() WHERE id = $1`,
      [userId, nl, cursor]
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function addOneLife(userId: string): Promise<LivesSnapshot> {
  const economy = await remoteConfigService.getEffectiveEconomy();
  const LIVES_CAP = economy.livesMax;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const curRow = await client.query<{ lives_current: number | null }>(
      `SELECT lives_current FROM users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    if (curRow.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    const lives = Math.max(0, Math.min(LIVES_CAP, Number(curRow.rows[0]?.lives_current ?? LIVES_CAP)));
    const nl = Math.min(LIVES_CAP, lives + 1);
    
    // If lives are fully refilled, remove refill cursor
    const cursor = nl >= LIVES_CAP ? null : new Date();

    await client.query(
      `UPDATE users SET lives_current = $2, lives_refill_cursor = $3, updated_at = NOW() WHERE id = $1`,
      [userId, nl, cursor]
    );
    await client.query('COMMIT');
    return reconcileLives(userId);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

