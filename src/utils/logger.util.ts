/**
 * Logger utility with request context support.
 * Provides helper functions for logging with request ID for distributed tracing.
 */

import { Request } from 'express';
import { logger } from '../config/logger';

/**
 * Extract request ID from request object
 */
export function getRequestId(req: Request | undefined): string {
  if (!req) return 'no-req';
  return (req as Request & { id?: string }).id || 'no-id';
}

/**
 * Log with request context
 */
export function logWithContext(
  level: 'info' | 'warn' | 'error' | 'debug',
  message: string,
  req?: Request,
  meta?: Record<string, unknown>
): void {
  const requestId = getRequestId(req);
  const contextMeta = {
    requestId,
    ...(req ? {
      method: req.method,
      url: req.url,
      userAgent: req.headers['user-agent'],
    } : {}),
    ...meta,
  };

  logger[level](`[${requestId}] ${message}`, contextMeta);
}

/**
 * Convenience methods
 */
export const logInfo = (message: string, req?: Request, meta?: Record<string, unknown>) => 
  logWithContext('info', message, req, meta);

export const logWarn = (message: string, req?: Request, meta?: Record<string, unknown>) => 
  logWithContext('warn', message, req, meta);

export const logError = (message: string, req?: Request, meta?: Record<string, unknown>) => 
  logWithContext('error', message, req, meta);

export const logDebug = (message: string, req?: Request, meta?: Record<string, unknown>) => 
  logWithContext('debug', message, req, meta);
