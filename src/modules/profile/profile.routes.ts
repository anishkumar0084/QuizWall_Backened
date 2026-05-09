import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as ctrl from './profile.controller';
import { profileAvatarUploadMiddleware } from './profile.multer';
import { fcmTokenValidator, updateProfileValidator } from './profile.validator';

const r = Router();

r.get('/me', authenticate, ctrl.getProfile);
r.get('/me/achievements', authenticate, ctrl.getAchievements);
r.patch('/me', authenticate, updateProfileValidator, validate, ctrl.updateProfile);
r.post('/me/avatar', authenticate, profileAvatarUploadMiddleware, ctrl.uploadAvatar);
r.post('/me/daily-reward/claim', authenticate, ctrl.claimDailyReward);
r.post('/me/fcm-token', authenticate, fcmTokenValidator, validate, ctrl.registerFcmToken);

export default r;
