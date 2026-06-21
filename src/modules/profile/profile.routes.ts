import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as ctrl from './profile.controller';
import { profileAvatarUploadMiddleware } from './profile.multer';
import { fcmTokenValidator, updateProfileValidator, shopPurchaseValidator, shopConsumeValidator } from './profile.validator';

const r = Router();

/**
 * @openapi
 * /v1/profile/me:
 *   get:
 *     summary: Get user profile
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   $ref: '#/components/schemas/User'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.get('/me', authenticate, ctrl.getProfile);
r.get('/me/achievements', authenticate, ctrl.getAchievements);
r.patch('/me', authenticate, updateProfileValidator, validate, ctrl.updateProfile);
r.post('/me/avatar', authenticate, profileAvatarUploadMiddleware, ctrl.uploadAvatar);
r.post('/me/daily-reward/claim', authenticate, ctrl.claimDailyReward);
r.post('/me/rewarded-ad-bonus', authenticate, ctrl.claimRewardedAdBonus);
r.post('/me/rewarded-ad-life', authenticate, ctrl.claimRewardedAdLife);

/**
 * @openapi
 * /v1/profile/me/shop/purchase:
 *   post:
 *     summary: Purchase item from shop
 *     tags: [Shop]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - itemId
 *             properties:
 *               itemId:
 *                 type: string
 *                 enum: [fifty_fifty, skip, double_dip, time_freeze, lives_refill]
 *                 example: fifty_fifty
 *     responses:
 *       200:
 *         description: Item purchased successfully
 *       400:
 *         description: Insufficient gems or invalid item
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.post('/me/shop/purchase', authenticate, shopPurchaseValidator, validate, ctrl.purchaseShop);
r.post('/me/shop/consume', authenticate, shopConsumeValidator, validate, ctrl.consumeShopPowerUp);
r.post('/me/fcm-token', authenticate, fcmTokenValidator, validate, ctrl.registerFcmToken);

export default r;
