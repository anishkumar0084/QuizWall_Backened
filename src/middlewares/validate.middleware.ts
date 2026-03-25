import { NextFunction, Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { error } from '../utils/response.util';

export function validate(req: Request, res: Response, next: NextFunction): void {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    error(res, 'Validation failed', 400, errors.array());
    return;
  }
  next();
}
