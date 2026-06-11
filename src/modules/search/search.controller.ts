import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import * as searchService from './search.service';

export async function search(req: AuthenticatedRequest, res: Response): Promise<void> {
  const q = String(req.query.q ?? '');
  const limit = Math.min(30, Math.max(1, parseInt(String(req.query.limit || '20'), 10)));
  const goal = req.query.goal != null ? String(req.query.goal) : undefined;
  const data = await searchService.searchAll(req.user!.userId, q, limit, goal);
  res.json(data);
}

export async function getPublicProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = String(req.params.userId ?? '').trim();
  const profile = await searchService.getPublicUserProfile(userId);
  res.json(profile);
}
