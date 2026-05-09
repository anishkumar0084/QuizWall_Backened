import { createServer } from 'http';
import app from './app';
import { config } from './config/env';
import { disconnectRedis, connectRedis } from './config/redis';
import { pool, testDbConnection } from './config/database';
import { prisma } from './config/prisma';
import { ensureOptionalTables } from './config/ensure-schema';
import { logger } from './config/logger';
import { tryInitFirebaseFromDisk } from './modules/notifications/fcm-admin.service';
import { quizService } from './modules/quiz/quiz.service';
import { attachLiveBattle } from './modules/battle/battle.socket';

async function bootstrap(): Promise<void> {
  await testDbConnection();
  await ensureOptionalTables();
  await prisma.$connect();
  await connectRedis();
  await tryInitFirebaseFromDisk();

  const httpServer = createServer(app);
  attachLiveBattle(httpServer);

  const server = httpServer.listen(config.PORT, '0.0.0.0', () => {
    logger.info(`QuizWala API listening on 0.0.0.0:${config.PORT} (LAN + localhost)`);
    // Fire-and-forget: today's daily set in Redis + DB so first app open is fast.
    void quizService.warmDailyChallengeCache();
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await pool.end();
    await prisma.$disconnect().catch(() => undefined);
    await disconnectRedis();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err: Error) => {
  logger.error(`Fatal: ${err.message}`);
  process.exit(1);
});
