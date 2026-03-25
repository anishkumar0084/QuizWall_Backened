import { NextFunction, Response } from 'express';
import { config } from '../config/env';
import { AuthenticatedRequest } from '../types';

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
