import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { optionalAuthenticate } from '../../middlewares/optionalAuth.middleware';
import { requireAnonymousDeviceWhenNoUser } from '../../middlewares/anonymousDevice.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { quizLimiter } from '../../middlewares/rateLimit.middleware';
import * as ctrl from './quiz.controller';
import { scoreValidator, submitValidator } from './quiz.validator';

const r = Router();

const guestOrUserQuiz = [optionalAuthenticate, requireAnonymousDeviceWhenNoUser, quizLimiter] as const;

r.get('/questions', ...guestOrUserQuiz, ctrl.getQuestions);
r.post('/submit', authenticate, submitValidator, validate, ctrl.submitQuiz);
r.post('/score', ...guestOrUserQuiz, scoreValidator, validate, ctrl.submitScore);
r.get('/daily-challenge', authenticate, ctrl.getDailyChallenge);
r.get('/history', authenticate, ctrl.getHistory);

export default r;
