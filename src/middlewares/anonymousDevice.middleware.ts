import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../types';

/**
 * When there is no Bearer user, require `X-Device-Id` so anonymous play limits can be enforced.
 */
export function requireAnonymousDeviceWhenNoUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (req.user) {
    next();
    return;
  }
  const raw = req.headers['x-device-id'];
  const id = typeof raw === 'string' ? raw.trim() : '';
  if (id.length < 16) {
    res.status(400).json({
      success: false,
      message: 'X-Device-Id header is required for guest play',
      code: 'DEVICE_ID_REQUIRED',
    });
    return;
  }
  req.anonymousDeviceId = id.slice(0, 200);
  next();
}
