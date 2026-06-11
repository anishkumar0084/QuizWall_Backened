/**
 * Performance monitoring middleware.
 * Tracks slow requests and provides metrics for APM tools.
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';
import { getRequestId } from '../utils/logger.util';
import { normalizeRoutePath, recordHttpRequest } from '../utils/metrics.util';

// Configurable thresholds
const SLOW_REQUEST_THRESHOLD_MS = 1000; // 1 second
const VERY_SLOW_REQUEST_THRESHOLD_MS = 5000; // 5 seconds

interface RequestMetrics {
  requestId: string;
  method: string;
  url: string;
  statusCode: number;
  duration: number;
  userAgent?: string;
  userId?: string;
}

/**
 * Track request performance and log slow requests
 */
export function performanceMonitoring(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();
  const requestId = getRequestId(req);

  // Capture original end method
  const originalEnd = res.end;

  // Override end method to capture metrics
  res.end = function(this: Response, ...args: unknown[]): Response {
    const duration = Date.now() - startTime;
    
    const metrics: RequestMetrics = {
      requestId,
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration,
      userAgent: req.headers['user-agent'],
      userId: (req as Request & { user?: { userId?: string } }).user?.userId,
    };

    // Log very slow requests as warnings
    if (duration > VERY_SLOW_REQUEST_THRESHOLD_MS) {
      logger.warn(`[${requestId}] VERY SLOW REQUEST`, metrics);
    }
    // Log slow requests as info
    else if (duration > SLOW_REQUEST_THRESHOLD_MS) {
      logger.info(`[${requestId}] Slow request detected`, metrics);
    }
    // Log all requests in debug mode
    else {
      logger.debug(`[${requestId}] Request completed`, metrics);
    }

    recordHttpRequest(
      req.method,
      normalizeRoutePath(req.path || req.url),
      res.statusCode,
      duration
    );

    // Call original end method
    return originalEnd.apply(this, args as Parameters<typeof originalEnd>);
  };

  next();
}

/**
 * Helper to extract performance metrics from request
 * Useful for custom performance tracking in specific endpoints
 */
export function getRequestDuration(req: Request): number {
  const startTime = (req as Request & { _startTime?: number })._startTime;
  if (!startTime) return 0;
  return Date.now() - startTime;
}

/**
 * Attach start time to request for custom performance tracking
 */
export function markRequestStart(req: Request): void {
  (req as Request & { _startTime?: number })._startTime = Date.now();
}
