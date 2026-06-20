import 'express-async-errors';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { getPoolStats, pool } from './config/database';
import { config } from './config/env';
import { logger } from './config/logger';
import { redisClient } from './config/redis';
import { swaggerSpec } from './config/swagger';
import { errorMiddleware } from './middlewares/error.middleware';
import { generalLimiter } from './middlewares/rateLimit.middleware';
import { requestIdMiddleware } from './middlewares/requestId.middleware';
import { performanceMonitoring } from './middlewares/performance.middleware';
import { renderPrometheusMetrics } from './utils/metrics.util';
import { initSentry, sentryRequestHandler, sentryTracingHandler, sentryErrorHandler } from './config/sentry';

import authRoutes from './modules/auth/auth.routes';
import categoriesRoutes from './modules/categories/categories.routes';
import quizRoutes from './modules/quiz/quiz.routes';
import leaderboardRoutes from './modules/leaderboard/leaderboard.routes';
import profileRoutes from './modules/profile/profile.routes';
import adminRoutes from './modules/admin/admin.routes';
import configRoutes from './modules/config/config.routes';
import battleRoutes from './modules/battle/battle.routes';
import questsRoutes from './modules/quests/quests.routes';
import searchRoutes from './modules/search/search.routes';
import paymentsRoutes from './modules/payments/payments.routes';
import { razorpayWebhook, revenuecatWebhook } from './modules/payments/payments.webhook';
import monetizationRoutes from './modules/monetization/monetization.routes';

initSentry();

const app = express();
app.set('trust proxy', 1);

app.use(sentryRequestHandler());
app.use(sentryTracingHandler());

const corsOrigin =
  config.CORS_ORIGIN === '*'
    ? true
    : config.CORS_ORIGIN.split(',').map((s) => s.trim());

app.use(helmet());
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-Id', 'X-Request-ID'],
  })
);
app.use(compression());
app.post('/webhook/razorpay', express.raw({ type: 'application/json' }), razorpayWebhook);
app.post('/webhook/revenuecat', revenuecatWebhook);
app.use(express.json({ limit: '10mb' }));
app.use(requestIdMiddleware);
app.use(performanceMonitoring);

// Custom morgan token for request ID
morgan.token('id', (req) => (req as express.Request & { id?: string }).id || '-');

app.use(
  morgan(':id :method :url :status :response-time ms', {
    stream: { write: (msg: string) => logger.info(msg.trim()) },
  })
);
app.use(generalLimiter);

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: config.APP_VERSION,
    ...(config.GIT_COMMIT && { gitCommit: config.GIT_COMMIT }),
  });
});

/** Readiness: PostgreSQL + Redis must respond (use behind load balancers / orchestrators). */
app.get('/health/ready', async (_req, res) => {
  const checks = {
    database: false,
    redis: false,
  };
  
  try {
    await pool.query('SELECT 1');
    checks.database = true;
  } catch (e) {
    logger.error('Database health check failed', { error: e instanceof Error ? e.message : String(e) });
  }
  
  try {
    await redisClient.ping();
    checks.redis = true;
  } catch (e) {
    logger.error('Redis health check failed', { error: e instanceof Error ? e.message : String(e) });
  }
  
  const allHealthy = Object.values(checks).every(v => v);
  
  if (allHealthy) {
    res.json({
      status: 'ready',
      timestamp: new Date().toISOString(),
      checks,
    });
  } else {
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      checks,
    });
  }
});

/** Prometheus metrics for monitoring (Grafana, Datadog, etc.) */
app.get('/metrics', (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(renderPrometheusMetrics(getPoolStats()));
});

// Swagger API documentation (only in dev/staging)
if (config.NODE_ENV !== 'production') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customSiteTitle: 'NebulaQuiz AI API Docs',
    customCss: '.swagger-ui .topbar { display: none }',
  }));
  app.get('/api-docs.json', (_req, res) => {
    res.json(swaggerSpec);
  });
  logger.info('Swagger UI available at /api-docs');
}

app.use('/v1/auth', authRoutes);
app.use('/v1/config', configRoutes);
app.use('/v1/categories', categoriesRoutes);
app.use('/v1/quiz', quizRoutes);
app.use('/v1/leaderboard', leaderboardRoutes);
app.use('/v1/profile', profileRoutes);
app.use('/v1/battle', battleRoutes);
app.use('/v1/quests', questsRoutes);
app.use('/v1/search', searchRoutes);
app.use('/v1/payments', paymentsRoutes);
app.use('/v1/monetization', monetizationRoutes);
app.use('/v1/admin', adminRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});

app.use(sentryErrorHandler());
app.use(errorMiddleware);

export default app;
