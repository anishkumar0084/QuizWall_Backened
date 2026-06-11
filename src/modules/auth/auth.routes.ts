import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { authLimiter } from '../../middlewares/rateLimit.middleware';
import { loginValidator, registerValidator, googleAuthValidator, forgotPasswordValidator, verifyOtpValidator, resetPasswordValidator } from './auth.validator';
import * as ctrl from './auth.controller';

const r = Router();

/**
 * @openapi
 * /v1/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *               - name
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *               password:
 *                 type: string
 *                 minLength: 6
 *                 example: SecurePass123
 *               name:
 *                 type: string
 *                 example: John Doe
 *               studyGoal:
 *                 type: string
 *                 enum: [neet, jee, upsc, cat, gate, general]
 *                 example: neet
 *     responses:
 *       201:
 *         description: User registered successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *                     accessToken:
 *                       type: string
 *                     refreshToken:
 *                       type: string
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       409:
 *         description: Email already registered
 */
r.post('/register', authLimiter, registerValidator, validate, ctrl.register);

/**
 * @openapi
 * /v1/auth/login:
 *   post:
 *     summary: Login with email and password
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *               password:
 *                 type: string
 *                 example: SecurePass123
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *                     accessToken:
 *                       type: string
 *                     refreshToken:
 *                       type: string
 *       401:
 *         description: Invalid credentials or account disabled
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 */
r.post('/login', authLimiter, loginValidator, validate, ctrl.login);
r.post('/google', authLimiter, googleAuthValidator, validate, ctrl.googleAuth);
r.post('/forgot-password', authLimiter, forgotPasswordValidator, validate, ctrl.forgotPassword);
r.post('/verify-otp', authLimiter, verifyOtpValidator, validate, ctrl.verifyOtp);
r.post('/reset-password', authLimiter, resetPasswordValidator, validate, ctrl.resetPassword);
r.post('/refresh-token', ctrl.refreshToken);
r.post('/logout', authenticate, ctrl.logout);

/**
 * @openapi
 * /v1/auth/me:
 *   get:
 *     summary: Get current user profile
 *     tags: [Authentication]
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
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/User'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
r.get('/me', authenticate, ctrl.getProfile);

export default r;
