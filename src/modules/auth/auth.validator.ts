import { body } from 'express-validator';

/** Matches Flutter `Validators.isValidPassword` (min 6). Stronger rules optional for production. */
export const registerValidator = [
  body('name').trim().notEmpty().isLength({ min: 2, max: 100 }),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6, max: 128 }),
  body('targetExam').optional().isString().trim().isLength({ min: 1, max: 32 }),
];

export const loginValidator = [body('email').isEmail().normalizeEmail(), body('password').notEmpty()];

export const googleAuthValidator = [
  body('idToken').notEmpty().withMessage('idToken is required'),
  body('deviceId').optional().isString(),
  body('targetExam').optional().isString().trim().isLength({ min: 1, max: 32 }),
];

export const forgotPasswordValidator = [body('email').isEmail().normalizeEmail()];

export const verifyOtpValidator = [
  body('email').isEmail().normalizeEmail(),
  body('otp').trim().isLength({ min: 4, max: 8 }),
];

export const resetPasswordValidator = [
  body('email').isEmail().normalizeEmail(),
  body('otp').trim().isLength({ min: 4, max: 8 }),
  body('newPassword').isLength({ min: 6, max: 128 }),
];
