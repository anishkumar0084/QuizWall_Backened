import { Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { friendChallengeService } from './friend-challenge.service';

export async function createFriendChallenge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as {
    categoryId: string;
    difficulty?: string;
    questionCount?: number;
  };
  const result = await friendChallengeService.create(req.user!.userId, body);
  res.status(201).json(result);
}

export async function getFriendChallenge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const code = String(req.params.code || '');
  const result = await friendChallengeService.getByCode(req.user!.userId, code);
  res.json(result);
}

export async function submitFriendChallenge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const code = String(req.params.code || '');
  const body = req.body as {
    answers: { questionId: string; selectedOption: string }[];
    timeTakenSeconds: number;
  };
  const normalized = {
    answers: body.answers.map((a) => ({
      ...a,
      selectedOption: a.selectedOption.toUpperCase(),
    })),
    timeTakenSeconds: body.timeTakenSeconds,
  };
  const result = await friendChallengeService.submit(req.user!.userId, code, normalized);
  res.json(result);
}
