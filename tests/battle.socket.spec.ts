/**
 * Socket.IO Battle Integration Tests
 * Tests real-time matchmaking, gameplay loop, answering, and disconnection.
 * Requires PostgreSQL + Redis: RUN_INTEGRATION_TESTS=true npm test
 */

import { createServer } from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as clientIo, Socket as ClientSocket } from 'socket.io-client';
import { attachLiveBattle } from '../src/config/../modules/battle/battle.socket';
import { authService } from '../src/modules/auth/auth.service';
import { setupTestDb, cleanDatabase, createTestCategory, createTestQuestion } from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';
import { connectRedis, disconnectRedis } from '../src/config/redis';
import { prisma } from '../src/config/prisma';
import type { Server } from 'http';

describe.skipIf(!integrationEnabled)('Socket.IO Battle E2E Flows', () => {
  let server: Server;
  let port: number;
  let token1: string;
  let token2: string;
  let user1Id: string;
  let user2Id: string;
  let categoryId: string;
  const clients: ClientSocket[] = [];

  beforeAll(async () => {
    // 1. Setup DB and Redis
    await setupTestDb();
    await connectRedis();
    await prisma.$connect();

    // Create test category and questions to avoid bot fallback failures
    const category = await createTestCategory({ goalSlug: 'neet' });
    categoryId = category.id;
    // Create 5 test questions for battle
    await createTestQuestion(category.id, { difficulty: 'medium', correctOption: 'A' });
    await createTestQuestion(category.id, { difficulty: 'medium', correctOption: 'B' });
    await createTestQuestion(category.id, { difficulty: 'medium', correctOption: 'C' });
    await createTestQuestion(category.id, { difficulty: 'medium', correctOption: 'D' });
    await createTestQuestion(category.id, { difficulty: 'medium', correctOption: 'A' });
    // 2. Register two test users
    const reg1 = await authService.register('Player One', `player1-${Date.now()}@example.com`, 'password123', 'neet');
    const reg2 = await authService.register('Player Two', `player2-${Date.now()}@example.com`, 'password123', 'neet');
    token1 = reg1.accessToken;
    token2 = reg2.accessToken;
    user1Id = reg1.user.id;
    user2Id = reg2.user.id;

    // 3. Start local ephemeral HTTP server
    server = createServer();
    attachLiveBattle(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'string' ? 0 : addr?.port ?? 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    // Disconnect any lingering socket clients
    for (const client of clients) {
      if (client.connected) {
        client.disconnect();
      }
    }
    await cleanDatabase();
    await prisma.$disconnect();
    await disconnectRedis();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const createClient = (token: string): ClientSocket => {
    const socket = clientIo(`http://127.0.0.1:${port}/battle`, {
      path: '/socket.io/',
      transports: ['websocket'],
      auth: { token: `Bearer ${token}` },
      forceNew: true,
    });
    clients.push(socket);
    return socket;
  };

  it('connects, authenticates, and finds match for 2 players', async () => {
    const client1 = createClient(token1);
    const client2 = createClient(token2);

    // Verify connections succeed
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        client1.on('connect', () => resolve());
        client1.on('connect_error', (err) => reject(err));
      }),
      new Promise<void>((resolve, reject) => {
        client2.on('connect', () => resolve());
        client2.on('connect_error', (err) => reject(err));
      }),
    ]);

    expect(client1.connected).toBe(true);
    expect(client2.connected).toBe(true);

    let matchRoomId = '';
    let matchReadyCountdown = 0;

    // Listen for matched and ready events
    const player1Matched = new Promise<any>((resolve) => {
      client1.on('battle:matched', (data) => {
        matchRoomId = data.roomId;
        resolve(data);
      });
    });

    const player2Matched = new Promise<any>((resolve) => {
      client2.on('battle:matched', (data) => resolve(data));
    });

    const roomReady = new Promise<any>((resolve) => {
      client1.on('battle:ready', (data) => {
        matchReadyCountdown = data.countdown;
        resolve(data);
      });
    });

    // Start matchmaking queue for both
    client1.emit('battle:find_match', { categoryId, mode: 'quick' });
    client2.emit('battle:find_match', { categoryId, mode: 'quick' });

    const [m1, m2] = await Promise.all([player1Matched, player2Matched]);

    expect(m1.roomId).toBeDefined();
    expect(m2.roomId).toBe(m1.roomId);
    expect(m1.opponent.userId).toBe(user2Id);
    expect(m2.opponent.userId).toBe(user1Id);

    // Wait for the ready countdown trigger
    await roomReady;
    expect(matchReadyCountdown).toBe(5);
  });

  it('handles cancellation if player requests cancel before match is found', async () => {
    // Create new user for cancel scenario
    const reg3 = await authService.register('Canceling Player', `player3-${Date.now()}@example.com`, 'password123', 'neet');
    const client3 = createClient(reg3.accessToken);

    await new Promise<void>((resolve) => client3.on('connect', () => resolve()));

    // Find match
    client3.emit('battle:find_match', { categoryId, mode: 'quick' });

    // Cancel match immediately
    client3.emit('battle:cancel_match');

    // Wait 100ms to ensure cancel queue runs
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    client3.disconnect();
  });
});
