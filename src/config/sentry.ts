import * as Sentry from '@sentry/node';
import type { Request, Response, NextFunction } from 'express';
import { config } from './env';
import { logger } from './logger';

let isSentryEnabled = false;

export function initSentry(): void {
  if (!config.SENTRY_DSN) {
    logger.info('Sentry DSN not found, running without Sentry error tracking.');
    return;
  }

  try {
    Sentry.init({
      dsn: config.SENTRY_DSN,
      environment: config.NODE_ENV,
      tracesSampleRate: 0.1,
    });
    isSentryEnabled = true;
    logger.info('Sentry error tracking initialized successfully.');
  } catch (e) {
    logger.error('Failed to initialize Sentry:', e);
  }
}

export function sentryRequestHandler() {
  const handlers = (Sentry as any).Handlers;
  if (isSentryEnabled && handlers && typeof handlers.requestHandler === 'function') {
    return handlers.requestHandler();
  }
  return (req: Request, res: Response, next: NextFunction) => next();
}

export function sentryTracingHandler() {
  const handlers = (Sentry as any).Handlers;
  if (isSentryEnabled && handlers && typeof handlers.tracingHandler === 'function') {
    return handlers.tracingHandler();
  }
  return (req: Request, res: Response, next: NextFunction) => next();
}

export function sentryErrorHandler() {
  const handlers = (Sentry as any).Handlers;
  if (isSentryEnabled && handlers && typeof handlers.errorHandler === 'function') {
    return handlers.errorHandler();
  }
  return (err: any, req: Request, res: Response, next: NextFunction) => next(err);
}
