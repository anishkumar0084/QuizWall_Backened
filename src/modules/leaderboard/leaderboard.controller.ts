import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { leaderboardService } from './leaderboard.service';

export async function getGlobal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10)));
  const uid = req.user!.userId;
  const rows = await leaderboardService.getGlobal(limit, uid);
  res.json(rows);
}

export async function getMyRank(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await leaderboardService.getMyRank(req.user!.userId);
  res.json(data);
}
