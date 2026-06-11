import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import * as service from './monetization.service';

export async function trackAction(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { action } = req.body as { action?: string };
  if (!action) {
    res.status(400).json({ success: false, message: 'action is required' });
    return;
  }
  const userId = req.user!.userId;
  const result = await service.trackAction(userId, action);
  res.json({ success: true, ...result });
}

export async function getNudge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const result = await service.getNudge(userId);
  res.json({ success: true, ...result });
}
