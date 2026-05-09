import { Response } from 'express';
import { config } from '../../config/env';
import { assertCanPlayCategoryQuiz } from '../profile/lives.service';
import { AuthenticatedRequest } from '../../types';
import { idempotencyHeader, readIdempotentJson, writeIdempotentJson } from '../../utils/idempotency.util';
import { anonymousQuotaService } from './anonymous-quota.service';
import { quizService } from './quiz.service';

const IDEM_SUBMIT_PREFIX = 'idem:q:submit';
const IDEM_SCORE_PREFIX = 'idem:q:score';

export async function getQuestions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const categoryId = String(req.query.categoryId || '');
  const difficulty = String(req.query.difficulty || 'medium');
  if (!categoryId) {
    res.status(400).json({ success: false, message: 'categoryId is required' });
    return;
  }
  if (!req.user) {
    const done = await anonymousQuotaService.getCompletedCount(req.anonymousDeviceId!);
    if (done >= config.ANONYMOUS_QUIZ_LIMIT) {
      res.status(403).json({
        success: false,
        message: 'Please register to play more quizzes and unlock the full app.',
        code: 'REGISTER_REQUIRED',
      });
      return;
    }
  } else {
    await assertCanPlayCategoryQuiz(req.user.userId);
  }
  const aiIdentity = req.user
    ? `u:${req.user.userId}`
    : `d:${req.anonymousDeviceId ?? 'unknown'}`;
  const items = await quizService.getQuestions(categoryId, difficulty, 10, aiIdentity);
  res.json(items);
}

export async function submitQuiz(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as {
    categoryId: string;
    answers: { questionId: string; selectedOption: string }[];
    timeTakenSeconds: number;
    isDailyChallenge?: boolean;
    practiceReview?: boolean;
  };
  const normalized = {
    ...body,
    answers: body.answers.map((a) => ({
      ...a,
      selectedOption: a.selectedOption.toUpperCase(),
    })),
    practiceReview: body.practiceReview === true,
  };
  const uid = req.user!.userId;
  const idem = idempotencyHeader(req);
  if (idem) {
    const cached = await readIdempotentJson<Record<string, unknown>>(IDEM_SUBMIT_PREFIX, uid, idem);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  const result = await quizService.submitQuiz(uid, normalized);
  if (idem) {
    await writeIdempotentJson(IDEM_SUBMIT_PREFIX, uid, idem, result);
  }
  res.json(result);
}

export async function submitScore(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as {
    categoryId: string;
    score: number;
    correctCount: number;
    totalQuestions: number;
    isDailyChallenge?: boolean;
  };
  const idem = idempotencyHeader(req);
  if (req.user) {
    const uid = req.user.userId;
    if (idem) {
      const cached = await readIdempotentJson<Record<string, unknown>>(IDEM_SCORE_PREFIX, uid, idem);
      if (cached) {
        res.json(cached);
        return;
      }
    }
    const result = await quizService.submitScore(uid, body);
    if (idem) {
      await writeIdempotentJson(IDEM_SCORE_PREFIX, uid, idem, result);
    }
    res.json(result);
    return;
  }
  const devId = req.anonymousDeviceId!;
  if (idem) {
    const cached = await readIdempotentJson<Record<string, unknown>>(IDEM_SCORE_PREFIX, `d:${devId}`, idem);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  const done = await anonymousQuotaService.getCompletedCount(devId);
  if (done >= config.ANONYMOUS_QUIZ_LIMIT) {
    res.status(403).json({
      success: false,
      message: 'Please register to play more quizzes and unlock the full app.',
      code: 'REGISTER_REQUIRED',
    });
    return;
  }
  await anonymousQuotaService.recordCompletion(devId);
  const guestPayload = {
    success: true,
    newTotalScore: 0,
    currentStreak: 0,
  };
  if (idem) {
    await writeIdempotentJson(IDEM_SCORE_PREFIX, `d:${devId}`, idem, guestPayload);
  }
  res.json(guestPayload);
}

export async function getDailyChallengeStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await quizService.getDailyChallengeStatus(req.user!.userId);
  res.json(result);
}

export async function getDailyChallenge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await quizService.getDailyChallenge(req.user!.userId);
  res.json(result);
}

export async function getHistory(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '10'), 10)));
  const result = await quizService.getHistory(req.user!.userId, page, limit);
  res.json(result);
}

export async function getCategoryStats(req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await quizService.getCategoryStats(req.user!.userId);
  res.json(result);
}

export async function getMistakesCount(req: AuthenticatedRequest, res: Response): Promise<void> {
  const count = await quizService.getMistakesCount(req.user!.userId);
  res.json({ count });
}

export async function getPracticeMistakes(req: AuthenticatedRequest, res: Response): Promise<void> {
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '10'), 10)));
  const result = await quizService.getPracticeMistakes(req.user!.userId, limit);
  res.json(result);
}
