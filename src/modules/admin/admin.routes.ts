import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { requireAdmin } from '../../middlewares/admin.middleware';
import * as ctrl from './admin.controller';

const r = Router();

r.use(authenticate, requireAdmin);

r.get('/dashboard', ctrl.getDashboard);
r.get('/categories', ctrl.listCategories);
r.get('/study-goals', ctrl.listStudyGoals);
r.patch('/study-goals/:slug', ctrl.patchStudyGoal);
r.get('/friend-challenges', ctrl.listFriendChallenges);
r.get('/users', ctrl.getUsers);
r.patch('/users/:id/toggle', ctrl.toggleUser);
r.patch('/users/:id/profile', ctrl.patchUserProfile);
r.post('/questions/generate', ctrl.generateQuestions);
r.post('/daily/warm', ctrl.warmDailyChallenge);
r.get('/settings/remote-config', ctrl.getRemoteSettings);
r.put('/settings/remote-config', ctrl.putRemoteSettings);
r.post('/settings/firebase-credentials', ctrl.postFirebaseCredentials);
r.get('/settings/firebase-status', ctrl.getFirebaseStatus);
r.post('/notifications/broadcast', ctrl.postBroadcastNotification);
r.get('/questions', ctrl.listQuestions);
r.delete('/questions/:id', ctrl.removeQuestion);

export default r;
