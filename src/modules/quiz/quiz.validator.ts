import { body } from 'express-validator';

export const submitValidator = [
  body('categoryId').isUUID(),
  body('answers').isArray({ min: 1 }),
  body('answers.*.questionId').isUUID(),
  body('answers.*.selectedOption').isIn(['A', 'B', 'C', 'D', 'a', 'b', 'c', 'd']),
  body('timeTakenSeconds').isInt({ min: 0 }),
];

export const scoreValidator = [
  body('categoryId').isUUID(),
  body('score').isInt({ min: 0 }),
  body('correctCount').isInt({ min: 0 }),
  body('totalQuestions').isInt({ min: 1 }),
];
