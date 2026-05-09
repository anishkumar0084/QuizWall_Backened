import 'express-async-errors';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { pool } from './config/database';
import { config } from './config/env';
import { logger } from './config/logger';
import { redisClient } from './config/redis';
import { errorMiddleware } from './middlewares/error.middleware';
import { generalLimiter } from './middlewares/rateLimit.middleware';

import authRoutes from './modules/auth/auth.routes';
import categoriesRoutes from './modules/categories/categories.routes';
import quizRoutes from './modules/quiz/quiz.routes';
import leaderboardRoutes from './modules/leaderboard/leaderboard.routes';
import profileRoutes from './modules/profile/profile.routes';
import adminRoutes from './modules/admin/admin.routes';
import configRoutes from './modules/config/config.routes';
import battleRoutes from './modules/battle/battle.routes';
import questsRoutes from './modules/quests/quests.routes';

const app = express();

const corsOrigin =
  config.CORS_ORIGIN === '*'
    ? true
    : config.CORS_ORIGIN.split(',').map((s) => s.trim());

app.use(helmet());
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-Id'],
  })
);
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(
  morgan('combined', {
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
  try {
    await pool.query('SELECT 1');
    await redisClient.ping();
    res.json({
      status: 'ready',
      timestamp: new Date().toISOString(),
      database: 'ok',
      redis: 'ok',
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unavailable';
    logger.error(`Readiness check failed: ${msg}`);
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      message: msg,
    });
  }
});

app.use('/v1/auth', authRoutes);
app.use('/v1/config', configRoutes);
app.use('/v1/categories', categoriesRoutes);
app.use('/v1/quiz', quizRoutes);
app.use('/v1/leaderboard', leaderboardRoutes);
app.use('/v1/profile', profileRoutes);
app.use('/v1/battle', battleRoutes);
app.use('/v1/quests', questsRoutes);
app.use('/v1/admin', adminRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});

app.use(errorMiddleware);

export default app;
