import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { claimQuestReward, getQuestsOverview } from './quests.service';

export async function listQuests(req: AuthenticatedRequest, res: Response): Promise<void> {
  const overview = await getQuestsOverview(req.user!.userId);
  res.json(overview);
}

export async function claimQuest(req: AuthenticatedRequest, res: Response): Promise<void> {
  const questId = String(req.params.questId || '').trim();
  const result = await claimQuestReward(req.user!.userId, questId);
  res.json({ success: true, ...result });
}
