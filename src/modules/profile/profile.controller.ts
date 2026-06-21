import { Response } from 'express';
import { query } from '../../config/database';
import { remoteConfigService } from '../config/remote-config.service';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';
import { invalidateLeaderboardCaches } from '../leaderboard/leaderboard.service';
import { applyStreak } from '../quiz/quiz.service';
import { getAchievementsForUser } from './achievements.service';
import type { LivesSnapshot } from './lives.service';
import { reconcileLives, addOneLife } from './lives.service';
import { AuthenticatedRequest } from '../../types';
import { HttpError } from '../../utils/httpError';
import { uploadUserAvatar } from '../../services/cloudinary-avatar.service';
import { fetchInventory, purchaseShopItem, consumePowerUp } from './shop.service';

type ProfileRow = {
  name: string;
  email: string;
  avatar: string | null;
  total_score: number;
  current_streak: number;
  games_played: number;
  gems: number;
  daily_reward_can_claim: boolean;
  target_exam: string;
  is_premium: boolean;
  premium_plan: string | null;
  premium_until: Date | null;
  created_at: Date;
};

function attachLives<T extends Record<string, unknown>>(body: T, snap: LivesSnapshot): T & { lives: object } {
  return {
    ...body,
    lives: {
      current: snap.current,
      max: snap.max,
      nextRefillAt: snap.nextRefillAt,
    },
  };
}

async function profileResponse(row: ProfileRow, userId: string) {
  const economy = await remoteConfigService.getEffectiveEconomy();
  const inventory = await fetchInventory(userId);
  return {
    name: row.name,
    email: row.email,
    avatarUrl: row.avatar,
    targetExam: row.target_exam.trim().toLowerCase(),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    totalScore: row.total_score,
    streak: row.current_streak,
    gamesPlayed: row.games_played,
    gems: row.gems,
    dailyReward: {
      canClaim: row.daily_reward_can_claim,
      rewardGems: economy.dailyRewardGems,
    },
    inventory,
    isPremium: Boolean(row.is_premium),
    premiumPlan: row.premium_plan,
    premiumUntil:
      row.premium_until instanceof Date
        ? row.premium_until.toISOString()
        : row.premium_until
          ? String(row.premium_until)
          : null,
  };
}

async function fetchProfileRow(userId: string): Promise<ProfileRow> {
  const r = await query(
    `SELECT u.name, u.email, u.avatar, u.target_exam, u.created_at, u.total_score, u.current_streak,
            COALESCE(u.is_premium, false) AS is_premium, u.premium_plan, u.premium_until,
            COALESCE(u.gems, 0)::int AS gems,
            COALESCE(lb.total_quizzes, 0)::int AS games_played,
            (
              u.last_daily_reward_claim_date IS NULL
              OR u.last_daily_reward_claim_date < (timezone('utc', now()))::date
            ) AS daily_reward_can_claim
     FROM users u
     LEFT JOIN leaderboard lb ON lb.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  );
  if (r.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  return r.rows[0] as ProfileRow;
}

export async function registerFcmToken(req: AuthenticatedRequest, res: Response): Promise<void> {
  const token = String((req.body as { token?: string }).token || '').trim();
  const platform = String((req.body as { platform?: string }).platform || 'other').toLowerCase();
  const safePlatform = ['android', 'ios', 'other'].includes(platform) ? platform : 'other';

  await query(
    `INSERT INTO user_fcm_tokens (user_id, token, platform)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, token)
     DO UPDATE SET platform = EXCLUDED.platform, updated_at = NOW()`,
    [req.user!.userId, token, safePlatform]
  );

  res.status(204).send();
}

export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const uid = req.user!.userId;
  const livesSnap = await reconcileLives(uid);
  const row = await fetchProfileRow(uid);
  res.json(attachLives(await profileResponse(row, uid), livesSnap));
}

export async function getAchievements(req: AuthenticatedRequest, res: Response): Promise<void> {
  const list = await getAchievementsForUser(req.user!.userId);
  res.json({ achievements: list });
}

export async function updateProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as { name?: unknown; targetExam?: unknown };
  const nameCandidate = typeof body.name === 'string' ? body.name.trim() : '';
  const examCandidate = typeof body.targetExam === 'string' ? body.targetExam.trim() : '';

  let targetExamSlug: string | undefined;
  if (examCandidate.length > 0) {
    targetExamSlug = await normalizeStudyGoalSlug(examCandidate);
  }

  let nameFinal: string | undefined;
  if (nameCandidate.length >= 2) {
    nameFinal = nameCandidate;
  }

  if (!nameFinal && !targetExamSlug) {
    throw new HttpError(400, 'No valid fields to update');
  }

  const assignments: string[] = [];
  const values: unknown[] = [];
  if (nameFinal !== undefined) {
    values.push(nameFinal);
    assignments.push(`name = $${values.length}`);
  }
  if (targetExamSlug !== undefined) {
    values.push(targetExamSlug);
    assignments.push(`target_exam = $${values.length}`);
    await invalidateLeaderboardCaches();
  }
  assignments.push('updated_at = NOW()');

  values.push(req.user!.userId);
  await query(`UPDATE users SET ${assignments.join(', ')} WHERE id = $${values.length}`, values);

  const uid = req.user!.userId;
  const livesSnap = await reconcileLives(uid);
  const row = await fetchProfileRow(uid);
  res.json(attachLives(await profileResponse(row, uid), livesSnap));
}

/** Multipart field `photo` (JPEG / PNG / WebP, max 2 MB). Requires Cloudinary env. */
export async function uploadAvatar(req: AuthenticatedRequest, res: Response): Promise<void> {
  const file = req.file;
  if (!file?.buffer?.length) {
    throw new HttpError(400, 'Missing image file (field name: photo)');
  }

  try {
    const url = await uploadUserAvatar(file.buffer, req.user!.userId);
    await query(`UPDATE users SET avatar = $1, updated_at = NOW() WHERE id = $2`, [url, req.user!.userId]);
  } catch (e) {
    if (e instanceof HttpError && e.status === 503) {
      throw e;
    }
    const msg = e instanceof Error ? e.message : 'Avatar upload failed';
    throw new HttpError(500, msg);
  }

  const uid = req.user!.userId;
  const livesSnap = await reconcileLives(uid);
  const row = await fetchProfileRow(uid);
  res.json(attachLives(await profileResponse(row, uid), livesSnap));
}

/** UTC calendar day; idempotent same-day. */
export async function claimDailyReward(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const economy = await remoteConfigService.getEffectiveEconomy();
  const reward = economy.dailyRewardGems;
  if (reward <= 0) {
    throw new HttpError(503, 'Daily reward is disabled');
  }

  const upd = await query(
    `UPDATE users SET
       gems = gems + $1,
       last_daily_reward_claim_date = (timezone('utc', now()))::date,
       updated_at = NOW()
     WHERE id = $2
       AND (
         last_daily_reward_claim_date IS NULL
         OR last_daily_reward_claim_date < (timezone('utc', now()))::date
       )
     RETURNING id`,
    [reward, userId]
  );

  if (upd.rows.length === 0) {
    const exists = await query(`SELECT 1 FROM users WHERE id = $1`, [userId]);
    if (exists.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    throw new HttpError(409, 'Daily reward already claimed');
  }

  await applyStreak(userId);
  const livesSnap = await reconcileLives(userId);
  const row = await fetchProfileRow(userId);
  res.json(
    attachLives(
      {
        gemsGranted: reward,
        ...(await profileResponse(row, userId)),
      },
      livesSnap
    )
  );
}

/** After user completes a rewarded ad (client-side). Capped per UTC day. */
export async function claimRewardedAdBonus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const economy = await remoteConfigService.getEffectiveEconomy();
  const reward = economy.rewardedAdGems;
  const maxPerDay = economy.rewardedAdMaxPerDay;
  if (reward <= 0 || maxPerDay <= 0) {
    throw new HttpError(503, 'Rewarded ad bonus is disabled');
  }

  const sel = await query<{
    rewarded_ad_claims_utc_date: string | null;
    rewarded_ad_claims_count: number;
  }>(
    `SELECT rewarded_ad_claims_utc_date::text, rewarded_ad_claims_count
     FROM users WHERE id = $1`,
    [userId]
  );
  if (sel.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const row = sel.rows[0]!;
  const todayRow = await query<{ d: string }>(
    `SELECT (timezone('utc', now()))::date::text AS d`
  );
  const todayStr = todayRow.rows[0]!.d;
  let count = Number(row.rewarded_ad_claims_count) || 0;
  if (row.rewarded_ad_claims_utc_date !== todayStr) {
    count = 0;
  }
  if (count >= maxPerDay) {
    throw new HttpError(429, 'Rewarded ad limit reached for today');
  }

  const upd = await query(
    `UPDATE users SET
       gems = gems + $1,
       rewarded_ad_claims_utc_date = (timezone('utc', now()))::date,
       rewarded_ad_claims_count = $2,
       updated_at = NOW()
     WHERE id = $3
     RETURNING id`,
    [reward, count + 1, userId]
  );
  if (upd.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }

  const livesSnap = await reconcileLives(userId);
  const profileRow = await fetchProfileRow(userId);
  res.json(
    attachLives(
      {
        gemsGranted: reward,
        rewardedAdClaimsToday: count + 1,
        rewardedAdMaxPerDay: maxPerDay,
        ...(await profileResponse(profileRow, userId)),
      },
      livesSnap
    )
  );
}

export async function purchaseShop(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const itemId = String((req.body as { itemId?: string }).itemId || '').trim();
  await purchaseShopItem(userId, itemId);
  const livesSnap = await reconcileLives(userId);
  const row = await fetchProfileRow(userId);
  res.json(attachLives(await profileResponse(row, userId), livesSnap));
}

export async function consumeShopPowerUp(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const itemId = String((req.body as { itemId?: string }).itemId || '').trim();
  const inventory = await consumePowerUp(userId, itemId);
  res.json({ success: true, inventory });
}

export async function claimRewardedAdLife(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  
  // Verify economy has ads enabled
  const economy = await remoteConfigService.getEffectiveEconomy();
  const maxPerDay = economy.rewardedAdMaxPerDay;
  if (maxPerDay <= 0) {
    throw new HttpError(503, 'Rewarded ad bonus is disabled');
  }

  // Check today's claims count to enforce daily limit
  const sel = await query<{
    rewarded_ad_claims_utc_date: string | null;
    rewarded_ad_claims_count: number;
  }>(
    `SELECT rewarded_ad_claims_utc_date::text, rewarded_ad_claims_count
     FROM users WHERE id = $1`,
    [userId]
  );
  if (sel.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const row = sel.rows[0]!;
  const todayRow = await query<{ d: string }>(
    `SELECT (timezone('utc', now()))::date::text AS d`
  );
  const todayStr = todayRow.rows[0]!.d;
  let count = Number(row.rewarded_ad_claims_count) || 0;
  if (row.rewarded_ad_claims_utc_date !== todayStr) {
    count = 0;
  }
  if (count >= maxPerDay) {
    throw new HttpError(429, 'Rewarded ad limit reached for today');
  }

  // Increment claims count
  await query(
    `UPDATE users SET
       rewarded_ad_claims_utc_date = (timezone('utc', now()))::date,
       rewarded_ad_claims_count = $1,
       updated_at = NOW()
     WHERE id = $2`,
    [count + 1, userId]
  );

  // Directly award 1 life
  const livesSnap = await addOneLife(userId);
  const profileRow = await fetchProfileRow(userId);
  res.json(attachLives(await profileResponse(profileRow, userId), livesSnap));
}
