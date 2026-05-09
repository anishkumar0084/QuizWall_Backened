import type { Namespace } from 'socket.io';
import { query } from '../../config/database';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { leaderboardService } from '../leaderboard/leaderboard.service';
import { applyStreak, quizService } from '../quiz/quiz.service';
import { modeConfig, queueKey } from './battle-mode-config';
import type { ActiveBattleRoom, AuthSocket, BattleMode, BattlePlayer, WaitingPlayer } from './live-battle.types';

function stripQuestionForClient(q: Record<string, unknown>): Record<string, unknown> {
  return {
    id: q.id,
    question: q.question,
    options: q.options,
    difficulty: q.difficulty,
    categoryId: q.categoryId,
  };
}

export class LiveBattleManager {
  constructor(private readonly namespace: Namespace) {}

  private readonly queues = new Map<string, WaitingPlayer[]>();

  private readonly rooms = new Map<string, ActiveBattleRoom>();

  private readonly socketToRoom = new Map<string, string>();

  private readonly socketToQueueKey = new Map<string, string>();

  cancelQueue(socketId: string): void {
    const key = this.socketToQueueKey.get(socketId);
    if (!key) {
      return;
    }
    const q = this.queues.get(key) ?? [];
    const next = q.filter((w) => w.socketId !== socketId);
    if (next.length === 0) {
      this.queues.delete(key);
    } else {
      this.queues.set(key, next);
    }
    this.socketToQueueKey.delete(socketId);
  }

  enqueueOrMatch(socket: AuthSocket, body: { categoryId: string | null; mode: BattleMode }): void {
    const userId = socket.data.userId!;
    const { categoryId, mode } = body;
    const studyGoalSlug = socket.data.studyGoalSlug ?? 'general';
    const key = queueKey(mode, categoryId, studyGoalSlug);
    const name = socket.data.displayName ?? 'Player';
    const entry: WaitingPlayer = {
      socketId: socket.id,
      userId,
      name,
      categoryId,
      mode,
      studyGoalSlug,
    };

    const bucket = this.queues.get(key) ?? [];
    bucket.push(entry);
    this.socketToQueueKey.set(socket.id, key);

    if (bucket.length < 2) {
      this.queues.set(key, bucket);
      return;
    }

    const a = bucket.shift()!;
    const b = bucket.shift()!;
    this.queues.set(key, bucket);
    this.socketToQueueKey.delete(a.socketId);
    this.socketToQueueKey.delete(b.socketId);

    if (a.userId === b.userId) {
      bucket.push(a, b);
      this.queues.set(key, bucket);
      this.socketToQueueKey.set(a.socketId, key);
      this.socketToQueueKey.set(b.socketId, key);
      return;
    }

    void this.startBattle(a, b);
  }

  private async pickRandomCategory(studyGoalSlug: string): Promise<{ id: string; name: string }> {
    const r = await query(
      `SELECT id, name FROM categories
       WHERE is_active = true AND goal_slug = $1
       ORDER BY RANDOM() LIMIT 1`,
      [studyGoalSlug]
    );
    if (r.rows.length === 0) {
      logger.warn(`No categories for goal ${studyGoalSlug}, falling back to any active category`);
      const any = await query(
        `SELECT id, name FROM categories WHERE is_active = true ORDER BY RANDOM() LIMIT 1`
      );
      if (any.rows.length === 0) {
        throw new Error('No active categories');
      }
      const row = any.rows[0] as { id: string; name: string };
      return { id: String(row.id), name: String(row.name) };
    }
    const row = r.rows[0] as { id: string; name: string };
    return { id: String(row.id), name: String(row.name) };
  }

  private async resolveCategory(a: WaitingPlayer, b: WaitingPlayer): Promise<{ id: string; name: string }> {
    const goal = a.studyGoalSlug || b.studyGoalSlug || 'general';
    if (a.categoryId && b.categoryId && a.categoryId === b.categoryId) {
      const cat = await query(
        `SELECT id, name FROM categories WHERE id = $1 AND is_active = true AND goal_slug = $2`,
        [a.categoryId, goal]
      );
      if (cat.rows.length === 0) {
        throw new Error('Invalid category for study goal');
      }
      const row = cat.rows[0] as { id: string; name: string };
      return { id: String(row.id), name: String(row.name) };
    }
    const specific = a.categoryId ?? b.categoryId;
    if (specific) {
      const cat = await query(
        `SELECT id, name FROM categories WHERE id = $1 AND is_active = true AND goal_slug = $2`,
        [specific, goal]
      );
      if (cat.rows.length === 0) {
        throw new Error('Invalid category for study goal');
      }
      const row = cat.rows[0] as { id: string; name: string };
      return { id: String(row.id), name: String(row.name) };
    }
    return this.pickRandomCategory(goal);
  }

  private async startBattle(a: WaitingPlayer, b: WaitingPlayer): Promise<void> {
    try {
      const { id: categoryId, name: categoryName } = await this.resolveCategory(a, b);
      const mode = a.mode;
      const mc = modeConfig(mode);
      const socketA = this.namespace.sockets.get(a.socketId) as AuthSocket | undefined;
      const socketB = this.namespace.sockets.get(b.socketId) as AuthSocket | undefined;
      if (!socketA?.connected || !socketB?.connected) {
        logger.warn('Live battle match aborted — socket disconnected');
        return;
      }

      const { questions } = await quizService.getQuestionsOrderedForChallenge(
        categoryId,
        mc.difficulty,
        mc.questionCount,
        `battle:${a.userId}:${b.userId}`
      );

      const roomId = `br_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

      const pA: BattlePlayer = { userId: a.userId, socketId: a.socketId, name: a.name };
      const pB: BattlePlayer = { userId: b.userId, socketId: b.socketId, name: b.name };

      const room: ActiveBattleRoom = {
        id: roomId,
        categoryId,
        categoryName,
        mode,
        suddenDeath: mc.suddenDeath,
        secondsPerQuestion: mc.secondsPerQuestion,
        questions,
        players: [pA, pB],
        currentIndex: 0,
        scores: { [a.userId]: 0, [b.userId]: 0 },
        correctCounts: { [a.userId]: 0, [b.userId]: 0 },
        roundAnswers: {},
        questionTimer: null,
        ended: false,
      };

      this.rooms.set(roomId, room);
      this.socketToRoom.set(a.socketId, roomId);
      this.socketToRoom.set(b.socketId, roomId);

      socketA.join(`battleRoom:${roomId}`);
      socketB.join(`battleRoom:${roomId}`);

      const payloadBase = {
        roomId,
        categoryId,
        categoryName,
        mode,
        questionCount: questions.length,
        secondsPerQuestion: mc.secondsPerQuestion,
        suddenDeath: mc.suddenDeath,
      };

      socketA.emit('battle:matched', {
        ...payloadBase,
        opponent: { userId: b.userId, name: b.name },
        youArePlayerIndex: 0,
      });
      socketB.emit('battle:matched', {
        ...payloadBase,
        opponent: { userId: a.userId, name: a.name },
        youArePlayerIndex: 1,
      });

      setTimeout(() => {
        this.namespace.to(`battleRoom:${roomId}`).emit('battle:ready', { countdown: 5 });
      }, 400);

      setTimeout(() => void this.sendQuestion(roomId, 0), 5400);
    } catch (e) {
      logger.error(`Live battle start failed: ${e instanceof Error ? e.message : e}`);
      const msg = e instanceof Error ? e.message : 'Battle failed';
      const sockA = this.namespace.sockets.get(a.socketId);
      const sockB = this.namespace.sockets.get(b.socketId);
      sockA?.emit('battle:error', { message: msg });
      sockB?.emit('battle:error', { message: msg });
    }
  }

  private clearQuestionTimer(room: ActiveBattleRoom): void {
    if (room.questionTimer) {
      clearTimeout(room.questionTimer);
      room.questionTimer = null;
    }
  }

  private sendQuestion(roomId: string, index: number): void {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }
    if (index >= room.questions.length) {
      void this.finishBattle(roomId, null, false);
      return;
    }

    room.currentIndex = index;
    room.roundAnswers = {};
    this.clearQuestionTimer(room);

    const q = room.questions[index];
    const total = room.questions.length;
    this.namespace.to(`battleRoom:${roomId}`).emit('battle:question', {
      roomId,
      questionNumber: index + 1,
      total,
      seconds: room.secondsPerQuestion,
      question: stripQuestionForClient(q),
    });

    room.questionTimer = setTimeout(() => {
      void this.resolveRound(roomId);
    }, room.secondsPerQuestion * 1000);
  }

  submitAnswer(roomId: string, userId: string, questionId: string, selectedIndex: number): void {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }
    const q = room.questions[room.currentIndex];
    if (!q || String(q.id) !== questionId) {
      return;
    }
    const player = room.players.find((p) => p.userId === userId);
    if (!player) {
      return;
    }
    if (room.roundAnswers[userId] !== undefined) {
      return;
    }

    room.roundAnswers[userId] = selectedIndex;

    this.namespace.to(`battleRoom:${roomId}`).emit('battle:opponent_progress', {
      userId,
      answered: true,
    });

    const bothAnswered =
      room.roundAnswers[room.players[0].userId] !== undefined &&
      room.roundAnswers[room.players[1].userId] !== undefined;
    if (bothAnswered) {
      this.clearQuestionTimer(room);
      void this.resolveRound(roomId);
    }
  }

  private async resolveRound(roomId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }

    this.clearQuestionTimer(room);

    const q = room.questions[room.currentIndex];
    const correctIdx = Number((q as { correctIndex?: number }).correctIndex ?? 0);
    const explanation = (q as { explanation?: string | null }).explanation ?? null;

    const results: Record<string, boolean> = {};
    for (const p of room.players) {
      const sel = room.roundAnswers[p.userId];
      if (sel === undefined || sel === null) {
        results[p.userId] = false;
      } else {
        results[p.userId] = sel === correctIdx;
      }
    }

    for (const p of room.players) {
      if (results[p.userId]) {
        room.scores[p.userId] += config.QUIZ_SCORE_PER_CORRECT;
        room.correctCounts[p.userId] += 1;
      }
    }

    this.namespace.to(`battleRoom:${roomId}`).emit('battle:question_result', {
      correctIndex: correctIdx,
      explanation,
      scores: { ...room.scores },
    });

    if (room.suddenDeath) {
      const correctIds = room.players.filter((p) => results[p.userId]).map((p) => p.userId);
      const wrongIds = room.players.filter((p) => !results[p.userId]).map((p) => p.userId);
      if (correctIds.length === 1 && wrongIds.length === 1) {
        await this.finishBattle(roomId, correctIds[0], false);
        return;
      }
    }

    const next = room.currentIndex + 1;
    if (next >= room.questions.length) {
      await this.finishBattle(roomId, null, false);
      return;
    }

    this.sendQuestion(roomId, next);
  }

  handleDisconnect(socket: AuthSocket): void {
    this.cancelQueue(socket.id);
    const roomId = this.socketToRoom.get(socket.id);
    if (!roomId) {
      return;
    }
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }
    const userId = socket.data.userId!;
    const opponent = room.players.find((p) => p.userId !== userId);
    if (!opponent) {
      this.cleanupRoom(roomId);
      return;
    }
    void this.finishBattle(roomId, opponent.userId, true);
  }

  private cleanupRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) {
      return;
    }
    this.clearQuestionTimer(room);
    for (const p of room.players) {
      this.socketToRoom.delete(p.socketId);
    }
    this.rooms.delete(roomId);
  }

  private async finishBattle(
    roomId: string,
    winnerUserId: string | null,
    byDisconnect: boolean
  ): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }
    room.ended = true;
    this.clearQuestionTimer(room);

    const [p0, p1] = room.players;
    let winner = winnerUserId;
    if (!byDisconnect && winner === null) {
      if (room.scores[p0.userId] > room.scores[p1.userId]) {
        winner = p0.userId;
      } else if (room.scores[p1.userId] > room.scores[p0.userId]) {
        winner = p1.userId;
      } else {
        winner = null;
      }
    }

    const questionIds = room.questions.map((q) => String(q.id));

    try {
      await query(
        `INSERT INTO live_battle_sessions (
          room_id, category_id, mode, player_a_id, player_b_id, winner_user_id, score_a, score_b, question_ids, ended_by_disconnect
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::uuid[], $10)`,
        [
          roomId,
          room.categoryId,
          room.mode,
          p0.userId,
          p1.userId,
          winner,
          room.scores[p0.userId],
          room.scores[p1.userId],
          questionIds,
          byDisconnect,
        ]
      );
    } catch (e) {
      logger.warn(`live_battle_sessions insert failed: ${e instanceof Error ? e.message : e}`);
    }

    for (const p of room.players) {
      const earned = room.scores[p.userId] ?? 0;
      if (earned > 0) {
        await query(`UPDATE users SET total_score = total_score + $2, updated_at = NOW() WHERE id = $1`, [
          p.userId,
          earned,
        ]);
        await leaderboardService.updateLeaderboard(p.userId, earned);
      }
      await applyStreak(p.userId);
    }

    for (const p of room.players) {
      const sock = this.namespace.sockets.get(p.socketId);
      if (sock) {
        const opp = room.players.find((x) => x.userId !== p.userId)!;
        sock.emit('battle:finished', {
          roomId,
          winnerUserId: winner,
          youWon: winner === p.userId,
          yourScore: room.scores[p.userId],
          opponentScore: room.scores[opp.userId],
          xpEarned: room.scores[p.userId],
          byDisconnect,
        });
      }
    }

    this.cleanupRoom(roomId);
  }
}
