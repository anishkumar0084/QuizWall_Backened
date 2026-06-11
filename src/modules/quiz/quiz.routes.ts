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

/**
 * @openapi
 * /v1/quiz/questions:
 *   get:
 *     summary: Get quiz questions
 *     tags: [Quiz]
 *     security:
 *       - bearerAuth: []
 *       - {}
 *     parameters:
 *       - in: query
 *         name: categoryId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Category ID for questions
 *       - in: query
 *         name: difficulty
 *         schema:
 *           type: string
 *           enum: [easy, medium, hard]
 *           default: easy
 *       - in: query
 *         name: count
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 10
 *       - in: query
 *         name: mode
 *         schema:
 *           type: string
 *           enum: [practice, challenge, daily]
 *           default: practice
 *     responses:
 *       200:
 *         description: Quiz questions retrieved successfully
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       404:
 *         description: Category not found
 */
r.get('/questions', ...guestOrUserQuiz, ctrl.getQuestions);

/**
 * @openapi
 * /v1/quiz/submit:
 *   post:
 *     summary: Submit quiz answers
 *     tags: [Quiz]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - sessionId
 *               - answers
 *             properties:
 *               sessionId:
 *                 type: string
 *                 format: uuid
 *               answers:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     questionId:
 *                       type: string
 *                       format: uuid
 *                     answer:
 *                       type: string
 *                       enum: [A, B, C, D]
 *                     timeTaken:
 *                       type: number
 *     responses:
 *       200:
 *         description: Quiz submitted successfully with score
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 *       404:
 *         description: Session not found
 */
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
/**
 * @openapi
 * /v1/quiz/daily-challenge/status:
 *   get:
 *     summary: Get daily challenge completion status
 *     tags: [Quiz]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Daily challenge status retrieved
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.get('/daily-challenge/status', authenticate, ctrl.getDailyChallengeStatus);

/**
 * @openapi
 * /v1/quiz/daily-challenge:
 *   get:
 *     summary: Get today's daily challenge questions
 *     tags: [Quiz]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Daily challenge questions retrieved
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.get('/daily-challenge', authenticate, ctrl.getDailyChallenge);
r.get('/history', authenticate, ctrl.getHistory);
r.get('/category-stats', authenticate, ctrl.getCategoryStats);
r.get('/mistakes-count', authenticate, ctrl.getMistakesCount);
r.post('/explain/:questionId', authenticate, ctrl.explainQuestion);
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

r.post('/report/:questionId', authenticate, ctrl.reportQuestion);

export default r;
