import { createServer } from 'http';
import app from './app';
import { config } from './config/env';
import { disconnectRedis, connectRedis } from './config/redis';
import { pool, testDbConnection } from './config/database';
import { prisma } from './config/prisma';
import { ensureOptionalTables } from './config/ensure-schema';
import { logger } from './config/logger';
import { tryInitFirebaseFromDisk } from './modules/notifications/fcm-admin.service';
import { attachLiveBattle } from './modules/battle/battle.socket';
import { ensureAllDefaultCategories } from './modules/categories/ensure-default-categories';
import { aiEngagementService } from './services/ai-engagement.service';

let socketIoInstance: ReturnType<typeof attachLiveBattle> | null = null;

async function bootstrap(): Promise<void> {
  await testDbConnection();
  await ensureOptionalTables();
  await prisma.$connect();
  await connectRedis();
  await tryInitFirebaseFromDisk();
  await ensureAllDefaultCategories();

  const httpServer = createServer(app);
  socketIoInstance = attachLiveBattle(httpServer);

  const server = httpServer.listen(config.PORT, '0.0.0.0', () => {
    logger.info(`NebulaQuiz AI API listening on 0.0.0.0:${config.PORT} (LAN + localhost)`);
    // Initialize automated AI user-engagement loop
    aiEngagementService.startAutomation();
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      logger.error(
        `Port ${config.PORT} is already in use. Run "npm run free-port" or stop the other process, then retry.`,
      );
      process.exit(1);
    }
    logger.error(`Server error: ${err.message}`);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down gracefully`);
    
    // Disconnect all Socket.IO clients first
    if (socketIoInstance) {
      logger.info('Disconnecting all Socket.IO clients...');
      socketIoInstance.disconnectSockets(true);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    aiEngagementService.stopAutomation();
    await pool.end().catch(() => undefined);
    await prisma.$disconnect().catch(() => undefined);
    await disconnectRedis();
    
    logger.info('Shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err: Error) => {
  logger.error(`Fatal: ${err.message}`);
  process.exit(1);
});
