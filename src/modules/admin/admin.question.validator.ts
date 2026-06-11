import { body, param } from 'express-validator';

const optionFields = [
  body('optionA').trim().isLength({ min: 1, max: 500 }),
  body('optionB').trim().isLength({ min: 1, max: 500 }),
  body('optionC').trim().isLength({ min: 1, max: 500 }),
  body('optionD').trim().isLength({ min: 1, max: 500 }),
];

export const createQuestionValidator = [
  body('categoryId').isUUID(),
  body('question').trim().isLength({ min: 5, max: 2000 }),
  ...optionFields,
  body('correctOption').trim().toUpperCase().isIn(['A', 'B', 'C', 'D']),
  body('difficulty').optional().isIn(['easy', 'medium', 'hard']),
  body('language').optional().isIn(['en', 'hi']),
  body('explanation').optional().trim().isLength({ max: 4000 }),
];

export const updateQuestionValidator = [
  param('id').isUUID(),
  body('question').optional().trim().isLength({ min: 5, max: 2000 }),
  body('optionA').optional().trim().isLength({ min: 1, max: 500 }),
  body('optionB').optional().trim().isLength({ min: 1, max: 500 }),
  body('optionC').optional().trim().isLength({ min: 1, max: 500 }),
  body('optionD').optional().trim().isLength({ min: 1, max: 500 }),
  body('correctOption').optional().trim().toUpperCase().isIn(['A', 'B', 'C', 'D']),
  body('difficulty').optional().isIn(['easy', 'medium', 'hard']),
  body('language').optional().isIn(['en', 'hi']),
  body('explanation').optional({ nullable: true }).trim().isLength({ max: 4000 }),
  body('categoryId').optional().isUUID(),
];

export const restoreQuestionValidator = [param('id').isUUID()];

export const createStudyGoalValidator = [
  body('slug')
    .trim()
    .toLowerCase()
    .matches(/^[a-z][a-z0-9_]{1,30}$/)
    .withMessage('slug: lowercase letters, numbers, underscore; 2–31 chars'),
  body('name').trim().isLength({ min: 2, max: 120 }),
  body('nameHindi').optional({ nullable: true }).trim().isLength({ max: 120 }),
  body('description').optional({ nullable: true }).trim().isLength({ max: 2000 }),
  body('sortOrder').optional().isInt({ min: 0, max: 9999 }),
];
