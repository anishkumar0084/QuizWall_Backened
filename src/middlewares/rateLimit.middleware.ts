import rateLimit from 'express-rate-limit';
import { config } from '../config/env';
import { AuthenticatedRequest } from '../types';

const msg = { success: false, message: 'Too many requests, please try again later.' };

export const generalLimiter = rateLimit({
  windowMs: config.RATE_LIMIT_GENERAL_WINDOW_MS,
  max: config.RATE_LIMIT_GENERAL_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: msg,
});

export const authLimiter = rateLimit({
  windowMs: config.RATE_LIMIT_AUTH_WINDOW_MS,
  max: config.RATE_LIMIT_AUTH_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: msg,
});

export const quizLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: msg,
});

/** After `authenticate` — limits verified quiz submissions (server-graded). */
export const quizSubmitLimiter = rateLimit({
  windowMs: config.QUIZ_SUBMIT_RATE_WINDOW_MS,
  max: config.QUIZ_SUBMIT_RATE_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: msg,
  keyGenerator: (req) => {
    const u = (req as AuthenticatedRequest).user?.userId;
    return u ? `quiz:submit:${u}` : `quiz:submit:ip:${req.ip}`;
  },
});

/** After optional auth + device id — limits client-reported score posts. */
export const quizScoreLimiter = rateLimit({
  windowMs: config.QUIZ_SCORE_RATE_WINDOW_MS,
  max: config.QUIZ_SCORE_RATE_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: msg,
  keyGenerator: (req) => {
    const r = req as AuthenticatedRequest;
    if (r.user?.userId) {
      return `quiz:score:u:${r.user.userId}`;
    }
    if (r.anonymousDeviceId) {
      return `quiz:score:d:${r.anonymousDeviceId}`;
    }
    return `quiz:score:ip:${req.ip}`;
  },
});

/** Admin endpoints rate limiter - prevents brute force on admin secret */
export const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many admin requests. Please try again later.' },
  keyGenerator: (req) => {
    const secret = req.headers['x-admin-secret'] as string;
    const userId = (req as AuthenticatedRequest).user?.userId;
    return `admin:${secret || userId || req.ip}`;
  },
});
