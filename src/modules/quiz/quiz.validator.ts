import { body } from 'express-validator';
import { config } from '../../config/env';

const maxQ = () => config.QUIZ_MAX_QUESTIONS_PER_SESSION;

export const submitValidator = [
  body('categoryId').isUUID(),
  body('answers')
    .isArray({ min: 1 })
    .custom((arr) => Array.isArray(arr) && arr.length <= maxQ())
    .withMessage(`answers must have at most ${config.QUIZ_MAX_QUESTIONS_PER_SESSION} items`),
  body('answers.*.questionId').isUUID(),
  body('answers.*.selectedOption').isIn(['A', 'B', 'C', 'D', 'a', 'b', 'c', 'd']),
  body('timeTakenSeconds').isInt({ min: 0, max: 86400 }),
  body('practiceReview').optional().isBoolean(),
];

export const scoreValidator = [
  body('categoryId').isUUID(),
  body('score').isInt({ min: 0 }),
  body('correctCount').isInt({ min: 0 }),
  body('totalQuestions')
    .isInt({ min: 1 })
    .custom((n) => Number(n) <= maxQ())
    .withMessage(`totalQuestions must be at most ${config.QUIZ_MAX_QUESTIONS_PER_SESSION}`),
  body('isDailyChallenge').optional().isBoolean(),
  body('correctCount')
    .custom((correct, { req }) => {
      const total = Number((req.body as { totalQuestions?: unknown }).totalQuestions);
      if (!Number.isFinite(total)) return false;
      return correct <= total;
    })
    .withMessage('correctCount cannot exceed totalQuestions'),
];
