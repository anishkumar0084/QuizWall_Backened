import type { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { remoteConfigService } from '../config/remote-config.service';
import { HttpError } from '../../utils/httpError';
import { reconcileLivesWithClient } from './lives.service';

export type ShopItemId =
  | 'lives_refill'
  | 'fifty_fifty'
  | 'time_freeze'
  | 'xp_booster'
  | 'streak_shield'
  | 'extra_questions_pack'
  | 'extra_battles_pack';

export type PowerUpItemId = Exclude<
  ShopItemId,
  'lives_refill' | 'extra_questions_pack' | 'extra_battles_pack'
>;

export type InventorySnapshot = {
  fiftyFifty: number;
  timeFreeze: number;
  xpBooster: number;
  streakShield: number;
};

const CATALOG: Record<
  ShopItemId,
  { gemCost: number; invColumn?: keyof InventorySnapshot }
> = {
  lives_refill: { gemCost: 20 },
  fifty_fifty: { gemCost: 15, invColumn: 'fiftyFifty' },
  time_freeze: { gemCost: 10, invColumn: 'timeFreeze' },
  xp_booster: { gemCost: 30, invColumn: 'xpBooster' },
  streak_shield: { gemCost: 25, invColumn: 'streakShield' },
  extra_questions_pack: { gemCost: 10 },
  extra_battles_pack: { gemCost: 15 },
};

const COLUMN_MAP: Record<keyof InventorySnapshot, string> = {
  fiftyFifty: 'inv_fifty_fifty',
  timeFreeze: 'inv_time_freeze',
  xpBooster: 'inv_xp_booster',
  streakShield: 'inv_streak_shield',
};

function isShopItemId(v: string): v is ShopItemId {
  return v in CATALOG;
}

function isPowerUpItemId(v: string): v is PowerUpItemId {
  return (
    v !== 'lives_refill' &&
    v !== 'extra_questions_pack' &&
    v !== 'extra_battles_pack' &&
    isShopItemId(v)
  );
}

async function ensureInventoryRow(client: PoolClient, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO user_shop_inventory (user_id) VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
}

export async function fetchInventory(userId: string): Promise<InventorySnapshot> {
  await pool.query(
    `INSERT INTO user_shop_inventory (user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [userId]
  );
  const r = await pool.query(
    `SELECT inv_fifty_fifty, inv_time_freeze, inv_xp_booster, inv_streak_shield
     FROM user_shop_inventory WHERE user_id = $1`,
    [userId]
  );
  if (r.rows.length === 0) {
    return { fiftyFifty: 0, timeFreeze: 0, xpBooster: 0, streakShield: 0 };
  }
  const row = r.rows[0] as Record<string, number>;
  return {
    fiftyFifty: Number(row.inv_fifty_fifty ?? 0),
    timeFreeze: Number(row.inv_time_freeze ?? 0),
    xpBooster: Number(row.inv_xp_booster ?? 0),
    streakShield: Number(row.inv_streak_shield ?? 0),
  };
}

export async function purchaseShopItem(
  userId: string,
  itemId: string
): Promise<{ gems: number; inventory: InventorySnapshot; lives: { current: number; max: number } }> {
  if (!isShopItemId(itemId)) {
    throw new HttpError(400, 'Unknown shop item');
  }
  const item = CATALOG[itemId];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userRow = await client.query<{ gems: number }>(
      `SELECT COALESCE(gems, 0)::int AS gems FROM users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    if (userRow.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    const gems = Number(userRow.rows[0]!.gems);
    if (gems < item.gemCost) {
      throw new HttpError(402, 'Not enough gems', undefined, 'INSUFFICIENT_GEMS');
    }

    await client.query(`UPDATE users SET gems = gems - $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      item.gemCost,
    ]);

    if (itemId === 'lives_refill') {
      const economy = await remoteConfigService.getEffectiveEconomy();
      await reconcileLivesWithClient(client, userId);
      await client.query(
        `UPDATE users SET lives_current = $2, lives_refill_cursor = NULL, updated_at = NOW() WHERE id = $1`,
        [userId, economy.livesMax]
      );
    } else if (itemId === 'extra_questions_pack' || itemId === 'extra_battles_pack') {
      const isQuestions = itemId === 'extra_questions_pack';
      const incQuestions = isQuestions ? 10 : 0;
      const incBattles = isQuestions ? 0 : 2;

      // Calculate current IST date string (YYYY-MM-DD)
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const istOffset = 5.5;
      const istTime = new Date(utc + 3600000 * istOffset);
      const istDateString = istTime.toISOString().split('T')[0];

      await client.query(
        `INSERT INTO user_daily_purchased_limits (user_id, date, extra_questions, extra_battles)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, date) DO UPDATE SET
           extra_questions = user_daily_purchased_limits.extra_questions + $3,
           extra_battles = user_daily_purchased_limits.extra_battles + $4,
           updated_at = NOW()`,
        [userId, istDateString, incQuestions, incBattles]
      );
    } else if (item.invColumn) {
      await ensureInventoryRow(client, userId);
      const col = COLUMN_MAP[item.invColumn];
      
      // Safe: Use whitelist-based column selection to prevent SQL injection
      let updateQuery: string;
      switch (col) {
        case 'inv_fifty_fifty':
          updateQuery = 'UPDATE user_shop_inventory SET inv_fifty_fifty = inv_fifty_fifty + 1, updated_at = NOW() WHERE user_id = $1';
          break;
        case 'inv_time_freeze':
          updateQuery = 'UPDATE user_shop_inventory SET inv_time_freeze = inv_time_freeze + 1, updated_at = NOW() WHERE user_id = $1';
          break;
        case 'inv_xp_booster':
          updateQuery = 'UPDATE user_shop_inventory SET inv_xp_booster = inv_xp_booster + 1, updated_at = NOW() WHERE user_id = $1';
          break;
        case 'inv_streak_shield':
          updateQuery = 'UPDATE user_shop_inventory SET inv_streak_shield = inv_streak_shield + 1, updated_at = NOW() WHERE user_id = $1';
          break;
        default:
          throw new HttpError(400, 'Invalid inventory column');
      }
      
      await client.query(updateQuery, [userId]);
    }

    const gemsAfter = await client.query<{ gems: number }>(
      `SELECT COALESCE(gems, 0)::int AS gems FROM users WHERE id = $1`,
      [userId]
    );
    const inv = await client.query(
      `SELECT inv_fifty_fifty, inv_time_freeze, inv_xp_booster, inv_streak_shield
       FROM user_shop_inventory WHERE user_id = $1`,
      [userId]
    );
    const livesSnap = await reconcileLivesWithClient(client, userId);
    await client.query('COMMIT');

    const invRow = inv.rows[0] as Record<string, number> | undefined;
    return {
      gems: Number(gemsAfter.rows[0]!.gems),
      inventory: {
        fiftyFifty: Number(invRow?.inv_fifty_fifty ?? 0),
        timeFreeze: Number(invRow?.inv_time_freeze ?? 0),
        xpBooster: Number(invRow?.inv_xp_booster ?? 0),
        streakShield: Number(invRow?.inv_streak_shield ?? 0),
      },
      lives: { current: livesSnap.current, max: livesSnap.max },
    };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/** Decrements one power-up charge; throws if empty. */
export async function consumePowerUp(userId: string, itemId: string): Promise<InventorySnapshot> {
  if (!isPowerUpItemId(itemId)) {
    throw new HttpError(400, 'Item cannot be consumed');
  }
  const item = CATALOG[itemId];
  const invKey = item.invColumn!;
  const col = COLUMN_MAP[invKey];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await ensureInventoryRow(client, userId);
    
    // Safe: Use whitelist-based column selection to prevent SQL injection
    let updateQuery: string;
    switch (col) {
      case 'inv_fifty_fifty':
        updateQuery = 'UPDATE user_shop_inventory SET inv_fifty_fifty = inv_fifty_fifty - 1, updated_at = NOW() WHERE user_id = $1 AND inv_fifty_fifty > 0 RETURNING inv_fifty_fifty, inv_time_freeze, inv_xp_booster, inv_streak_shield';
        break;
      case 'inv_time_freeze':
        updateQuery = 'UPDATE user_shop_inventory SET inv_time_freeze = inv_time_freeze - 1, updated_at = NOW() WHERE user_id = $1 AND inv_time_freeze > 0 RETURNING inv_fifty_fifty, inv_time_freeze, inv_xp_booster, inv_streak_shield';
        break;
      case 'inv_xp_booster':
        updateQuery = 'UPDATE user_shop_inventory SET inv_xp_booster = inv_xp_booster - 1, updated_at = NOW() WHERE user_id = $1 AND inv_xp_booster > 0 RETURNING inv_fifty_fifty, inv_time_freeze, inv_xp_booster, inv_streak_shield';
        break;
      case 'inv_streak_shield':
        updateQuery = 'UPDATE user_shop_inventory SET inv_streak_shield = inv_streak_shield - 1, updated_at = NOW() WHERE user_id = $1 AND inv_streak_shield > 0 RETURNING inv_fifty_fifty, inv_time_freeze, inv_xp_booster, inv_streak_shield';
        break;
      default:
        throw new HttpError(400, 'Invalid inventory column');
    }
    
    const r = await client.query(updateQuery, [userId]);
    if (r.rows.length === 0) {
      throw new HttpError(409, 'No power-ups left', undefined, 'INVENTORY_EMPTY');
    }
    await client.query('COMMIT');
    const row = r.rows[0] as Record<string, number>;
    return {
      fiftyFifty: Number(row.inv_fifty_fifty),
      timeFreeze: Number(row.inv_time_freeze),
      xpBooster: Number(row.inv_xp_booster),
      streakShield: Number(row.inv_streak_shield),
    };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/** Atomically consumes one XP booster if requested; returns score multiplier (1 or 2). */
export async function consumeXpBoosterIfRequested(
  client: PoolClient,
  userId: string,
  requested: boolean
): Promise<number> {
  if (!requested) {
    return 1;
  }
  await ensureInventoryRow(client, userId);
  const r = await client.query(
    `UPDATE user_shop_inventory
     SET inv_xp_booster = inv_xp_booster - 1, updated_at = NOW()
     WHERE user_id = $1 AND inv_xp_booster > 0
     RETURNING user_id`,
    [userId]
  );
  if (r.rows.length === 0) {
    throw new HttpError(409, 'No XP boosters left', undefined, 'INVENTORY_EMPTY');
  }
  return 2;
}

export { isShopItemId, isPowerUpItemId, CATALOG as SHOP_CATALOG };
