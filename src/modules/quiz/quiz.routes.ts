import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { optionalAuthenticate } from '../../middlewares/optionalAuth.middleware';
import { requireAnonymousDeviceWhenNoUser } from '../../middlewares/anonymousDevice.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { quizLimiter, quizScoreLimiter, quizSubmitLimiter } from '../../middlewares/rateLimit.middleware';
import * as fcc from './friend-challenge.controller';
import {
  friendChallengeCodeParam,
  friendChallengeCreateValidator,
  friendChallengeSubmitValidator,
} from './friend-challenge.validator';
import * as ctrl from './quiz.controller';
import { scoreValidator, submitValidator } from './quiz.validator';

const r = Router();

const guestOrUserQuiz = [optionalAuthenticate, requireAnonymousDeviceWhenNoUser, quizLimiter] as const;

r.get('/questions', ...guestOrUserQuiz, ctrl.getQuestions);
r.post('/submit', authenticate, quizSubmitLimiter, submitValidator, validate, ctrl.submitQuiz);
r.post(
  '/score',
  optionalAuthenticate,
  requireAnonymousDeviceWhenNoUser,
  quizScoreLimiter,
  scoreValidator,
  validate,
  ctrl.submitScore
);
r.get('/daily-challenge/status', authenticate, ctrl.getDailyChallengeStatus);
r.get('/daily-challenge', authenticate, ctrl.getDailyChallenge);
r.get('/history', authenticate, ctrl.getHistory);
r.get('/category-stats', authenticate, ctrl.getCategoryStats);
r.get('/mistakes-count', authenticate, ctrl.getMistakesCount);
r.get('/practice-mistakes', authenticate, quizLimiter, ctrl.getPracticeMistakes);

r.post(
  '/challenges',
  authenticate,
  quizSubmitLimiter,
  friendChallengeCreateValidator,
  validate,
  fcc.createFriendChallenge
);
r.get(
  '/challenges/:code',
  authenticate,
  quizSubmitLimiter,
  friendChallengeCodeParam,
  validate,
  fcc.getFriendChallenge
);
r.post(
  '/challenges/:code/submit',
  authenticate,
  quizSubmitLimiter,
  friendChallengeSubmitValidator,
  validate,
  fcc.submitFriendChallenge
);

export default r;
