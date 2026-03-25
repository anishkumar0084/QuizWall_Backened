import { Response } from 'express';
import { config } from '../../config/env';
import { AuthenticatedRequest } from '../../types';
import { anonymousQuotaService } from './anonymous-quota.service';
import { quizService } from './quiz.service';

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
  }
  const items = await quizService.getQuestions(categoryId, difficulty, 10);
  res.json(items);
}

export async function submitQuiz(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as {
    categoryId: string;
    answers: { questionId: string; selectedOption: string }[];
    timeTakenSeconds: number;
    isDailyChallenge?: boolean;
  };
  const normalized = {
    ...body,
    answers: body.answers.map((a) => ({
      ...a,
      selectedOption: a.selectedOption.toUpperCase(),
    })),
  };
  const result = await quizService.submitQuiz(req.user!.userId, normalized);
  res.json(result);
}

export async function submitScore(req: AuthenticatedRequest, res: Response): Promise<void> {
  const body = req.body as {
    categoryId: string;
    score: number;
    correctCount: number;
    totalQuestions: number;
  };
  if (req.user) {
    const result = await quizService.submitScore(req.user.userId, body);
    res.json(result);
    return;
  }
  const done = await anonymousQuotaService.getCompletedCount(req.anonymousDeviceId!);
  if (done >= config.ANONYMOUS_QUIZ_LIMIT) {
    res.status(403).json({
      success: false,
      message: 'Please register to play more quizzes and unlock the full app.',
      code: 'REGISTER_REQUIRED',
    });
    return;
  }
  await anonymousQuotaService.recordCompletion(req.anonymousDeviceId!);
  res.json({
    success: true,
    newTotalScore: 0,
    currentStreak: 0,
  });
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
