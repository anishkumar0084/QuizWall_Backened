import type { Server as HttpServer } from 'http';
import type { Namespace } from 'socket.io';
import { Server } from 'socket.io';
import { query } from '../../config/database';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { verifyAccessToken } from '../../utils/jwt.util';
import { LiveBattleManager } from './live-battle.manager';
import type { AuthSocket, BattleMode } from './live-battle.types';
import { checkBattlesLimit } from '../monetization/monetization.service';

let battleNsRef: Namespace | null = null;

export function getBattleOnlineCount(): number {
  const realCount = battleNsRef?.sockets.size ?? 0;
  // Base online count of 240 players
  const base = 240;
  const timeSeed = new Date().getMinutes() + (new Date().getHours() * 60);
  // Fluctuate by +/- 35 players throughout the day/hour
  const fluctuation = Math.round(Math.sin(timeSeed / 10) * 25) + Math.round(Math.cos(timeSeed / 60) * 10);
  return realCount + base + fluctuation;
}

export function attachLiveBattle(httpServer: HttpServer): Server {
  const corsOrigin =
    config.CORS_ORIGIN === '*'
      ? true
      : config.CORS_ORIGIN.split(',').map((s) => s.trim());

  function createSocketServer(path: string): Server {
    const io = new Server(httpServer, {
      path,
      cors: {
        origin: corsOrigin,
        credentials: true,
      },
    });

    const ns = io.of('/battle');
    if (!battleNsRef) {
      battleNsRef = ns;
    }

    const manager = new LiveBattleManager(ns);

    ns.use(async (socket, next) => {
      try {
        const auth = socket.handshake.auth as { token?: string } | undefined;
        let token = auth?.token?.replace(/^Bearer\s+/i, '')?.trim();
        if (!token) {
          const h = socket.handshake.headers.authorization;
          if (typeof h === 'string' && h.startsWith('Bearer ')) {
            token = h.slice(7).trim();
          }
        }
        if (!token) {
          return next(new Error('Unauthorized'));
        }
        const p = verifyAccessToken(token);
        socket.data.userId = p.userId;
        const r = await query(
          `SELECT name, COALESCE(NULLIF(TRIM(target_exam), ''), 'general') AS target_exam
           FROM users WHERE id = $1`,
          [p.userId]
        );
        const s = socket as AuthSocket;
        if (r.rows.length > 0) {
          const row = r.rows[0] as { name: string; target_exam: string };
          s.data.displayName = String(row.name);
          s.data.studyGoalSlug = String(row.target_exam).toLowerCase();
        } else {
          s.data.displayName = 'Player';
          s.data.studyGoalSlug = 'general';
        }
        next();
      } catch (e) {
        logger.debug(`Battle socket auth failed: ${e instanceof Error ? e.message : e}`);
        next(new Error('Unauthorized'));
      }
    });

    ns.on('connection', (socket) => {
      const s = socket as AuthSocket;
      const userId = s.data.userId!;

      // Check if the user is already in an active battle and reconnect them
      const activeRoomId = manager.findActiveRoomForUser(userId);
      if (activeRoomId) {
        manager.handlePlayerReconnect(s, activeRoomId);
      }

      socket.on('battle:find_match', async (payload: { categoryId?: string | null; mode?: string }) => {
        try {
          const mode = (payload?.mode ?? 'quick') as BattleMode;
          const categoryId =
            payload?.categoryId === undefined || payload?.categoryId === null || payload?.categoryId === ''
              ? null
              : String(payload.categoryId);

          // Enforce daily battle limit
          const limit = await checkBattlesLimit(userId);
          if (limit.blocked) {
            socket.emit('battle:error', {
              message: 'You have reached your daily battle limit. Upgrade to Premium or buy more battles with gems.',
              code: 'DAILY_LIMIT_EXCEEDED',
            });
            return;
          }

          manager.enqueueOrMatch(s, { categoryId, mode });
        } catch (err) {
          logger.error(`Battle find_match error: ${err}`);
          socket.emit('battle:error', { message: 'Internal server error' });
        }
      });

      socket.on('battle:cancel_match', () => {
        manager.cancelQueue(socket.id);
      });

      socket.on(
        'battle:answer',
        (payload: { roomId?: string; questionId?: string; selectedIndex?: number }) => {
          const userId = s.data.userId!;
          const roomId = String(payload?.roomId ?? '');
          const qid = String(payload?.questionId ?? '');
          const idx = Number(payload?.selectedIndex);
          if (!roomId || !qid || Number.isNaN(idx)) {
            return;
          }
          manager.submitAnswer(roomId, userId, qid, Math.trunc(idx));
        }
      );

      socket.on('disconnect', () => {
        manager.handleDisconnect(s);
      });
    });

    return io;
  }

  // Bind to both paths: standard '/socket.io/' and proxy-routing '/v1/socket.io/'
  const ioDefault = createSocketServer('/socket.io/');
  createSocketServer('/v1/socket.io/');

  return ioDefault;
}
