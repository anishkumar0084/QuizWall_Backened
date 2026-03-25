import app from './app';
import { config } from './config/env';
import { disconnectRedis, connectRedis } from './config/redis';
import { pool, testDbConnection } from './config/database';
import { logger } from './config/logger';

async function bootstrap(): Promise<void> {
  await testDbConnection();
  await connectRedis();
  const server = app.listen(config.PORT, '0.0.0.0', () => {
    logger.info(`QuizWala API listening on 0.0.0.0:${config.PORT} (LAN + localhost)`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await pool.end();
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
