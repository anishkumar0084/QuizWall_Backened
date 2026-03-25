import { createClient } from 'redis';
import { config } from './env';
import { logger } from './logger';

export const redisClient = createClient({
  socket: {
    host: config.REDIS_HOST,
    port: config.REDIS_PORT,
  },
  ...(config.REDIS_PASSWORD && { password: config.REDIS_PASSWORD }),
});

redisClient.on('error', (err: Error) => {
  logger.error(`Redis error: ${err.message}`);
});

export async function connectRedis(): Promise<void> {
  await redisClient.connect();
  logger.info('Redis connected');
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient.isOpen) {
    await redisClient.quit();
    logger.info('Redis disconnected');
  }
}
