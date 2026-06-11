import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';
import { logger } from '../config/logger';
import { config } from '../config/env';
import { HttpError } from '../utils/httpError';

export function errorMiddleware(
  err: Error & { status?: number; code?: string },
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = (req as Request & { id?: string }).id;
  logger.error(`[${requestId || 'no-id'}] ${err.message || err}`, {
    requestId,
    method: req.method,
    url: req.url,
    statusCode: err.status || 500,
  });

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ success: false, message: 'File too large' });
      return;
    }
    res.status(400).json({ success: false, message: err.message });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({
      success: false,
      message: err.message,
      errors: err.details,
      ...(err.code ? { code: err.code } : {}),
    });
    return;
  }

  if (err instanceof JsonWebTokenError) {
    res.status(401).json({ success: false, message: 'Invalid token' });
    return;
  }
  if (err instanceof TokenExpiredError) {
    res.status(401).json({ success: false, message: 'Token expired' });
    return;
  }
  if (err.code === '23505') {
    res.status(409).json({ success: false, message: 'Already exists' });
    return;
  }
  if (err.code === '23503') {
    res.status(400).json({ success: false, message: 'Invalid reference' });
    return;
  }

  const status = err.status || 500;
  const body: Record<string, unknown> = {
    success: false,
    message: err.message || 'Internal server error',
  };
  if (config.NODE_ENV !== 'production') {
    body.stack = err.stack;
  }
  res.status(status).json(body);
}
