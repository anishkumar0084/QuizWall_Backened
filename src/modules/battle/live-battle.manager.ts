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

  private readonly matchTimers = new Map<string, NodeJS.Timeout>();

  private readonly userDisconnectTimers = new Map<string, NodeJS.Timeout>();

  cancelQueue(socketId: string): void {
    const timer = this.matchTimers.get(socketId);
    if (timer) {
      clearTimeout(timer);
      this.matchTimers.delete(socketId);
    }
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
    
    // 1. Cancel any existing queue for this socket
    this.cancelQueue(socket.id);

    // 2. Remove any duplicate queue entries for this user ID across all queues
    for (const [qKey, players] of this.queues.entries()) {
      const filtered = players.filter((w) => {
        if (w.userId === userId) {
          const timer = this.matchTimers.get(w.socketId);
          if (timer) {
            clearTimeout(timer);
            this.matchTimers.delete(w.socketId);
          }
          this.socketToQueueKey.delete(w.socketId);
          return false;
        }
        return true;
      });
      if (filtered.length === 0) {
        this.queues.delete(qKey);
      } else {
        this.queues.set(qKey, filtered);
      }
    }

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

      // Start 10-second timer to spawn bot if no human matched (skip for friend invite challenges)
      if (!categoryId || !categoryId.startsWith('invite_')) {
        const timer = setTimeout(() => {
          void this.matchWithBot(socket.id, key);
        }, 10000);
        this.matchTimers.set(socket.id, timer);
      }
      return;
    }

    const a = bucket.shift()!;
    const b = bucket.shift()!;
    this.queues.set(key, bucket);

    // Clear matching timer for the waiting player
    const timerA = this.matchTimers.get(a.socketId);
    if (timerA) {
      clearTimeout(timerA);
      this.matchTimers.delete(a.socketId);
    }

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
    
    let aCat = a.categoryId;
    let bCat = b.categoryId;
    
    if (aCat && aCat.startsWith('invite_')) {
      const parts = aCat.split('_');
      aCat = parts[1] || null;
    }
    if (bCat && bCat.startsWith('invite_')) {
      const parts = bCat.split('_');
      bCat = parts[1] || null;
    }

    if (aCat && bCat && aCat === bCat) {
      const cat = await query(
        `SELECT id, name FROM categories WHERE id = $1 AND is_active = true`,
        [aCat]
      );
      if (cat.rows.length === 0) {
        throw new Error('Invalid category for study goal');
      }
      const row = cat.rows[0] as { id: string; name: string };
      return { id: String(row.id), name: String(row.name) };
    }
    const specific = aCat ?? bCat;
    if (specific) {
      const cat = await query(
        `SELECT id, name FROM categories WHERE id = $1 AND is_active = true`,
        [specific]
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
    room.questionSentAt = Date.now();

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

    const botPlayer = room.players.find((p) => p.userId === '00000000-0000-0000-0000-000000000000');
    if (botPlayer) {
      this.scheduleBotAnswer(roomId, botPlayer.userId, q);
    }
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

    const botPlayer = room.players.find((p) => p.userId === '00000000-0000-0000-0000-000000000000');
    if (botPlayer) {
      const humanPlayer = room.players.find((p) => p.userId !== botPlayer.userId);
      if (humanPlayer) {
        const botCorrect = results[botPlayer.userId];
        const humanCorrect = results[humanPlayer.userId];
        
        let comment = '';
        if (botCorrect && humanCorrect) {
          const comments = [
            "Nice, dono ka correct! 🤝",
            "Sahi hai, keep it up! 👏",
            "Great minds think alike! Sahi response. 👍"
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        } else if (botCorrect && !humanCorrect) {
          const comments = [
            "Aha! Point for me! 😎",
            "Tricky question, right? 😜",
            "Hehe, books me check karo! 📖",
            "Koi nahi, next question focus karo! 🛡️"
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        } else if (!botCorrect && humanCorrect) {
          const comments = [
            "Kya speed hai! Correct! 🚀",
            "Oh wow, outstanding! 👏",
            "Mera galat ho gaya, superb job! 😭",
            "Gazab response! Next one will be mine. 😉"
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        } else {
          const comments = [
            "Dono dabba gul! 😱",
            "Oops, dono ka galat. 🤓",
            "Chalo, at least we are in sync! 😂",
            "Yeh sach me hard tha! Next time. 🧪"
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        }
        
        setTimeout(() => {
          this.sendBotCommentary(roomId, comment);
        }, 1000);
      }
    }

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

    // If opponent is bot, finish battle instantly (no grace period needed)
    if (opponent.userId === '00000000-0000-0000-0000-000000000000') {
      void this.finishBattle(roomId, opponent.userId, true);
      return;
    }

    // Emit opponent disconnection notice with 10s grace countdown
    this.namespace.to(`battleRoom:${roomId}`).emit('battle:opponent_disconnected', {
      userId,
      graceSeconds: 10,
    });

    logger.info(`Player ${userId} disconnected from room ${roomId}. Starting 10-second grace period.`);

    const timer = setTimeout(() => {
      this.userDisconnectTimers.delete(userId);
      const oppDisconnected = this.userDisconnectTimers.has(opponent.userId);
      const winnerId = oppDisconnected ? null : opponent.userId;
      void this.finishBattle(roomId, winnerId, true);
    }, 10000);

    this.userDisconnectTimers.set(userId, timer);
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

  private sendBotCommentary(roomId: string, message: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const botPlayer = room.players.find((p) => p.userId === '00000000-0000-0000-0000-000000000000');
    if (!botPlayer) return;
    this.namespace.to(`battleRoom:${roomId}`).emit('battle:commentary', {
      senderId: botPlayer.userId,
      senderName: botPlayer.name,
      message,
    });
  }

  private async matchWithBot(socketId: string, key: string): Promise<void> {
    const timer = this.matchTimers.get(socketId);
    if (timer) {
      clearTimeout(timer);
      this.matchTimers.delete(socketId);
    }

    const bucket = this.queues.get(key) ?? [];
    const idx = bucket.findIndex((w) => w.socketId === socketId);
    if (idx === -1) {
      return;
    }
    const a = bucket.splice(idx, 1)[0];
    if (bucket.length === 0) {
      this.queues.delete(key);
    } else {
      this.queues.set(key, bucket);
    }
    this.socketToQueueKey.delete(socketId);

    const botNames = [
      'Aarav Sharma', 'Vihaan Patel', 'Aditya Verma', 'Sai Kumar', 'Arjun Singh',
      'Kabir Gupta', 'Ananya Iyer', 'Diya Sharma', 'Ishaan Reddy', 'Rohan Mehta',
      'Sneha Rao', 'Rahul Nair', 'Priya Joshi', 'Amit Choudhury', 'Neha Pandey',
      'Vikram Das', 'Pooja Mishra', 'Deepak Yadav'
    ];
    const botName = botNames[Math.floor(Math.random() * botNames.length)];
    const botSocketId = `bot_${Math.random().toString(36).slice(2, 9)}`;

    const b: WaitingPlayer = {
      socketId: botSocketId,
      userId: '00000000-0000-0000-0000-000000000000',
      name: botName,
      categoryId: a.categoryId,
      mode: a.mode,
      studyGoalSlug: a.studyGoalSlug,
    };

    await this.startBattleWithBot(a, b);
  }

  private async startBattleWithBot(a: WaitingPlayer, b: WaitingPlayer): Promise<void> {
    try {
      const { id: categoryId, name: categoryName } = await this.resolveCategory(a, b);
      const mode = a.mode;
      const mc = modeConfig(mode);
      const socketA = this.namespace.sockets.get(a.socketId) as AuthSocket | undefined;
      if (!socketA?.connected) {
        logger.warn('Live battle match with bot aborted — human socket disconnected');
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

      socketA.join(`battleRoom:${roomId}`);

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

      setTimeout(() => {
        this.namespace.to(`battleRoom:${roomId}`).emit('battle:ready', { countdown: 5 });
      }, 400);

      setTimeout(() => {
        const startComments = [
          "Let's see what you've got! All the best! 👍",
          "Taiyyar ho? Challenge accept karo! 🔥",
          "Aaj dekhte hain kisme kitna hai dum! 💪",
          "Hey there! Ready for a fast-paced battle? Let's go! 🚀"
        ];
        const comment = startComments[Math.floor(Math.random() * startComments.length)];
        this.sendBotCommentary(roomId, comment);
      }, 1500);

      setTimeout(() => void this.sendQuestion(roomId, 0), 5400);
    } catch (e) {
      logger.error(`Live battle start with bot failed: ${e instanceof Error ? e.message : e}`);
      const msg = e instanceof Error ? e.message : 'Battle failed';
      const sockA = this.namespace.sockets.get(a.socketId);
      sockA?.emit('battle:error', { message: msg });
    }
  }

  private scheduleBotAnswer(roomId: string, botUserId: string, question: Record<string, unknown>): void {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }

    const q = room.questions[room.currentIndex];
    if (!q || String(q.id) !== String(question.id)) {
      return;
    }

    const mc = modeConfig(room.mode);
    const qDiff = String(question.difficulty || '').toLowerCase();
    const difficulty = qDiff === 'easy' || qDiff === 'medium' || qDiff === 'hard' ? qDiff : (mc.difficulty || 'medium');
    let accuracy = 0.65;
    if (difficulty === 'easy') accuracy = 0.40;
    if (difficulty === 'hard') accuracy = 0.85;

    const isCorrect = Math.random() < accuracy;
    const correctIdx = Number((question as { correctIndex?: number }).correctIndex ?? 0);
    
    let selectedIndex = correctIdx;
    if (!isCorrect) {
      const optionsCount = Array.isArray(question.options) ? question.options.length : 4;
      const incorrectChoices = Array.from({ length: optionsCount }, (_, i) => i).filter((i) => i !== correctIdx);
      if (incorrectChoices.length > 0) {
        selectedIndex = incorrectChoices[Math.floor(Math.random() * incorrectChoices.length)];
      }
    }

    const delayMs = Math.floor(Math.random() * 5000) + 3000;
    const expectedIndex = room.currentIndex;

    setTimeout(() => {
      const currentRoom = this.rooms.get(roomId);
      if (!currentRoom || currentRoom.ended || currentRoom.currentIndex !== expectedIndex) {
        return;
      }
      this.submitAnswer(roomId, botUserId, String(question.id), selectedIndex);
      
      const botComments = [
        "Answered! Let's see if I got it. 🤓",
        "Phew! That one required some thinking. 🧠",
        "Submitted! Hope you're quick too! ⚡",
        "Done! Apka kya response hai? 😉"
      ];
      if (Math.random() < 0.3) {
        const comment = botComments[Math.floor(Math.random() * botComments.length)];
        this.sendBotCommentary(roomId, comment);
      }
    }, delayMs);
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

    // Clear any pending disconnect timers for both players in this room
    for (const p of room.players) {
      const timer = this.userDisconnectTimers.get(p.userId);
      if (timer) {
        clearTimeout(timer);
        this.userDisconnectTimers.delete(p.userId);
      }
    }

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
      if (p.userId === '00000000-0000-0000-0000-000000000000') {
        continue;
      }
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

    const botPlayer = room.players.find((p) => p.userId === '00000000-0000-0000-0000-000000000000');
    if (botPlayer) {
      const humanPlayer = room.players.find((p) => p.userId !== botPlayer.userId);
      if (humanPlayer) {
        let comment = '';
        if (winner === humanPlayer.userId) {
          const comments = [
            `Great game, ${humanPlayer.name}! Tum jeet gaye! 🏆`,
            `Outstanding play! Congratulate yourself. 👑`,
            `Haar gaya! 😭 Superb prep level, buddy. Keep it up!`,
            `Awesome game! Next match me dekhte hain. 😉`
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        } else if (winner === botPlayer.userId) {
          const comments = [
            `I won! 🥇 Nice try though, ${humanPlayer.name}.`,
            `Victory is mine! 😎 Hard luck, study more and try again!`,
            `Maza aya! Practice more to beat me. 📚`,
            `GG! Good challenge, let's rematch sometime.`
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        } else {
          const comments = [
            "Tie match! 🤝 Barabari ki takkar thi.",
            "It's a draw! GG, great effort. 🙌",
            "Score matching! Both did excellent."
          ];
          comment = comments[Math.floor(Math.random() * comments.length)];
        }
        
        setTimeout(() => {
          this.sendBotCommentary(roomId, comment);
        }, 800);
      }
    }

    for (const p of room.players) {
      if (p.userId === '00000000-0000-0000-0000-000000000000') {
        continue;
      }
      const sock = this.namespace.sockets.get(p.socketId);
      if (sock) {
        const opp = room.players.find((x) => x.userId !== p.userId)!;
        sock.emit('battle:finished', {
          roomId,
          winnerUserId: winner,
          youWon: winner === null ? null : (winner === p.userId),
          yourScore: room.scores[p.userId],
          opponentScore: room.scores[opp.userId],
          xpEarned: room.scores[p.userId],
          byDisconnect,
        });
      }
    }

    this.cleanupRoom(roomId);
  }

  findActiveRoomForUser(userId: string): string | null {
    for (const [roomId, room] of this.rooms.entries()) {
      if (!room.ended && room.players.some((p) => p.userId === userId)) {
        return roomId;
      }
    }
    return null;
  }

  handlePlayerReconnect(socket: AuthSocket, roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room || room.ended) {
      return;
    }
    const userId = socket.data.userId!;
    const player = room.players.find((p) => p.userId === userId);
    if (!player) {
      return;
    }

    // Clear user disconnect timer
    const timer = this.userDisconnectTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      this.userDisconnectTimers.delete(userId);
      logger.info(`Player ${userId} reconnected to room ${roomId}. Cleared disconnect timer.`);
    }

    // Update player socket ID and room mappings
    const oldSocketId = player.socketId;
    player.socketId = socket.id;

    this.socketToRoom.delete(oldSocketId);
    this.socketToRoom.set(socket.id, roomId);

    // Join room channel
    socket.join(`battleRoom:${roomId}`);

    // Notify opponent
    this.namespace.to(`battleRoom:${roomId}`).emit('battle:opponent_reconnected', {
      userId,
    });

    // Calculate remaining seconds for the current question
    let remainingSeconds = room.secondsPerQuestion;
    if (room.questionSentAt) {
      const elapsed = Math.floor((Date.now() - room.questionSentAt) / 1000);
      remainingSeconds = Math.max(0, room.secondsPerQuestion - elapsed);
    }

    const q = room.questions[room.currentIndex];
    const opp = room.players.find((p) => p.userId !== userId)!;

    socket.emit('battle:reconnected_state', {
      roomId,
      categoryId: room.categoryId,
      categoryName: room.categoryName,
      mode: room.mode,
      questionCount: room.questions.length,
      currentIndex: room.currentIndex,
      secondsPerQuestion: room.secondsPerQuestion,
      remainingSeconds,
      scores: room.scores,
      correctCounts: room.correctCounts,
      youArePlayerIndex: room.players.indexOf(player),
      opponent: { userId: opp.userId, name: opp.name },
      currentQuestion: stripQuestionForClient(q),
      yourAnswerIndex: room.roundAnswers[userId] !== undefined ? room.roundAnswers[userId] : null,
      opponentAnswered: room.roundAnswers[opp.userId] !== undefined,
    });
  }
}
