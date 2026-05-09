import { Response } from 'express';
import { query } from '../../config/database';
import { AuthenticatedRequest } from '../../types';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';
import { leaderboardService } from './leaderboard.service';

async function resolveLeaderboardGoal(req: AuthenticatedRequest): Promise<string> {
  const raw = req.query.goal as string | undefined;
  if (raw !== undefined && String(raw).trim() !== '') {
    return await normalizeStudyGoalSlug(String(raw).trim());
  }
  const r = await query(
    `SELECT COALESCE(NULLIF(TRIM(target_exam), ''), 'general') AS g FROM users WHERE id = $1`,
    [req.user!.userId]
  );
  const g = r.rows.length > 0 ? String((r.rows[0] as { g: string }).g).trim() : 'general';
  return await normalizeStudyGoalSlug(g);
}

export async function getGlobal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10)));
  const uid = req.user!.userId;
  const goal = await resolveLeaderboardGoal(req);
  const rows = await leaderboardService.getGlobal(limit, uid, goal);
  res.json(rows);
}

export async function getMyRank(req: AuthenticatedRequest, res: Response): Promise<void> {
  const goal = await resolveLeaderboardGoal(req);
  const data = await leaderboardService.getMyRank(req.user!.userId, goal);
  res.json(data);
}
