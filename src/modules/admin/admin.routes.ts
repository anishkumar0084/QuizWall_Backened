import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { requireAdmin } from '../../middlewares/admin.middleware';
import { adminLimiter } from '../../middlewares/rateLimit.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as ctrl from './admin.controller';
import {
  createQuestionValidator,
  createStudyGoalValidator,
  restoreQuestionValidator,
  updateQuestionValidator,
} from './admin.question.validator';

const r = Router();

r.use(adminLimiter, authenticate, requireAdmin);

r.get('/dashboard', ctrl.getDashboard);
r.get('/categories', ctrl.listCategories);
r.get('/study-goals', ctrl.listStudyGoals);
r.post('/study-goals', createStudyGoalValidator, validate, ctrl.createStudyGoal);
r.patch('/study-goals/:slug', ctrl.patchStudyGoal);
r.get('/friend-challenges', ctrl.listFriendChallenges);
r.get('/users', ctrl.getUsers);
r.get('/leaderboard', ctrl.getLeaderboard);
r.post('/leaderboard/reward', ctrl.rewardLeaderboardUser);
r.post('/leaderboard/reset-score', ctrl.resetLeaderboardUserScore);
r.get('/suspicious-logs', ctrl.getSuspiciousLogs);
r.patch('/users/:id/toggle', ctrl.toggleUser);
r.delete('/users/:id', ctrl.deleteUser);
r.patch('/users/:id/profile', ctrl.patchUserProfile);
r.post('/questions/generate', ctrl.generateQuestions);
r.post('/daily/warm', ctrl.warmDailyChallenge);
r.get('/settings/remote-config', ctrl.getRemoteSettings);
r.put('/settings/remote-config', ctrl.putRemoteSettings);
r.post('/settings/firebase-credentials', ctrl.postFirebaseCredentials);
r.get('/settings/firebase-status', ctrl.getFirebaseStatus);
r.post('/notifications/broadcast', ctrl.postBroadcastNotification);
r.post('/notifications/user', ctrl.postUserNotification);
r.get('/questions', ctrl.listQuestions);
r.post('/questions/bulk', ctrl.bulkCreateQuestions);
r.post('/questions', createQuestionValidator, validate, ctrl.createQuestion);
r.put('/questions/:id', updateQuestionValidator, validate, ctrl.updateQuestion);
r.patch('/questions/:id/restore', restoreQuestionValidator, validate, ctrl.restoreQuestion);
r.delete('/questions/:id', ctrl.removeQuestion);

r.post('/ai/autonomous-sync', ctrl.autonomousSync);

export default r;
