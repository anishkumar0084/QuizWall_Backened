import { NextFunction, Response } from 'express';
import { config } from '../config/env';
import { AuthenticatedRequest } from '../types';

/**
 * Allows admin routes if either:
 * - `X-Admin-Secret` matches `ADMIN_SECRET_KEY` (when set), or
 * - JWT user has `role === 'admin'`.
 * In production, prefer a strong `ADMIN_SECRET_KEY` or rely on admin JWTs only (leave secret empty).
 */
export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const secret = req.headers['x-admin-secret'];
  if (config.ADMIN_SECRET_KEY && secret === config.ADMIN_SECRET_KEY) {
    next();
    return;
  }
  if (req.user?.role === 'admin') {
    next();
    return;
  }
  res.status(403).json({ success: false, message: 'Forbidden' });
}
