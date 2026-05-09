import { param } from 'express-validator';

export const claimQuestValidator = [
  param('questId')
    .trim()
    .isLength({ min: 3, max: 72 })
    .matches(/^[a-z0-9_]+$/),
];
