import { body } from 'express-validator';

/** Flutter `PushTokenSyncService` body. */
export const fcmTokenValidator = [
  body('token').trim().notEmpty().isLength({ min: 10, max: 2048 }),
  body('platform').optional().isIn(['android', 'ios', 'other']),
];

/** `PATCH /profile/me` — provide at least one of `name`, `targetExam`. */
export const updateProfileValidator = [
  body('name').optional().trim().isLength({ min: 2, max: 80 }),
  body('targetExam').optional().trim().isLength({ min: 1, max: 32 }),
  body().custom((_v, { req }) => {
    const b = req.body as Record<string, unknown>;
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const te = typeof b.targetExam === 'string' ? b.targetExam.trim() : '';
    if (name.length === 0 && te.length === 0) {
      throw new Error('Provide name (2–80 chars) and/or targetExam');
    }
    if (name.length > 0 && name.length < 2) {
      throw new Error('Name must be 2–80 characters');
    }
    return true;
  }),
];
