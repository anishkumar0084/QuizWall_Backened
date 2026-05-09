import { Response } from 'express';
import { query } from '../../config/database';
import { config } from '../../config/env';
import { uploadUserAvatar } from '../../services/cloudinary-avatar.service';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';
import { invalidateLeaderboardCaches } from '../leaderboard/leaderboard.service';
import { applyStreak } from '../quiz/quiz.service';
import { getAchievementsForUser } from './achievements.service';
import type { LivesSnapshot } from './lives.service';
import { reconcileLives } from './lives.service';
import { AuthenticatedRequest } from '../../types';
import { HttpError } from '../../utils/httpError';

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

function profileResponse(row: ProfileRow) {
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
      rewardGems: config.DAILY_REWARD_GEMS,
    },
  };
}

async function fetchProfileRow(userId: string): Promise<ProfileRow> {
  const r = await query(
    `SELECT u.name, u.email, u.avatar, u.target_exam, u.created_at, u.total_score, u.current_streak,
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
  res.json(attachLives(profileResponse(row), livesSnap));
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
  res.json(attachLives(profileResponse(row), livesSnap));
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
  res.json(attachLives(profileResponse(row), livesSnap));
}

/** UTC calendar day; idempotent same-day. */
export async function claimDailyReward(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const reward = config.DAILY_REWARD_GEMS;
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
        ...profileResponse(row),
      },
      livesSnap
    )
  );
}
