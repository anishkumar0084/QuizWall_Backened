import { body, param } from 'express-validator';

export const friendChallengeCreateValidator = [
  body('categoryId').isUUID(),
  body('difficulty').optional().isIn(['easy', 'medium', 'hard']),
  body('questionCount').optional().isInt({ min: 5, max: 50 }),
];

export const friendChallengeCodeParam = [
  param('code')
    .trim()
    .isLength({ min: 6, max: 12 })
    .matches(/^[A-Za-z0-9]+$/),
];

export const friendChallengeSubmitValidator = [
  ...friendChallengeCodeParam,
  body('answers').isArray({ min: 1 }),
  body('answers.*.questionId').isUUID(),
  body('answers.*.selectedOption').isIn(['A', 'B', 'C', 'D', 'a', 'b', 'c', 'd']),
  body('timeTakenSeconds').isInt({ min: 0, max: 86400 }),
];
