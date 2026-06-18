/* eslint-disable @typescript-eslint/no-namespace */
/**
 * Request ID middleware for distributed tracing and debugging.
 * Adds a unique ID to each request for correlation across logs.
 */

import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

declare global {
  namespace Express {
    interface Request {
      /** Unique request ID for distributed tracing */
      id?: string;
    }
  }
}

/**
 * Generates or extracts a request ID for tracing.
 * - Uses X-Request-ID header if provided by client/load balancer
 * - Otherwise generates a new UUID
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Check if request ID already provided (e.g., from load balancer)
  const headerRequestId = req.headers['x-request-id'] as string | undefined;
  
  // Use existing ID or generate new one
  const requestId = headerRequestId || randomUUID();
  
  // Attach to request object
  req.id = requestId;
  
  // Add to response headers for client debugging
  res.setHeader('X-Request-ID', requestId);
  
  next();
}
