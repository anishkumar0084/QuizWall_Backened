import { query } from '../../config/database';
import { consumeOneLifeAfterQuiz } from '../profile/lives.service';
import { redisClient } from '../../config/redis';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { deleteCache, getCache, setCache } from '../../utils/cache.util';
import { HttpError } from '../../utils/httpError';
import { aiQuotaService } from '../ai/ai-quota.service';
import { geminiService } from '../ai/gemini.service';
import { leaderboardService } from '../leaderboard/leaderboard.service';
import { applyMistakesFromBreakdown } from './mistakes-sync.service';

function optionLetterToIndex(letter: string): number {
  return Math.max(0, 'ABCD'.indexOf(letter.toUpperCase()));
}

function rowToAppQuestion(row: Record<string, unknown>): Record<string, unknown> {
  const letter = String(row.correct_option ?? 'A');
  return {
    id: row.id,
    question: row.question,
    options: [row.option_a, row.option_b, row.option_c, row.option_d],
    correctIndex: optionLetterToIndex(letter),
    difficulty: row.difficulty,
    explanation: row.explanation ?? null,
    categoryId: row.category_id,
  };
}

function suggestedDifficultyFromAccuracy(accuracy: number): 'easy' | 'medium' | 'hard' {
  if (accuracy < 42) {
    return 'easy';
  }
  if (accuracy < 72) {
    return 'medium';
  }
  return 'hard';
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getISTDateString(d: Date): string {
  const istTime = d.getTime() + (5.5 * 60 * 60 * 1000);
  const istDate = new Date(istTime);
  const yyyy = istDate.getUTCFullYear();
  const mm = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(istDate.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getDaysDifferenceIST(d1: Date, d2: Date): number {
  const str1 = getISTDateString(d1);
  const str2 = getISTDateString(d2);
  
  const parts1 = str1.split('-').map(Number);
  const parts2 = str2.split('-').map(Number);
  
  const utc1 = Date.UTC(parts1[0], parts1[1] - 1, parts1[2]);
  const utc2 = Date.UTC(parts2[0], parts2[1] - 1, parts2[2]);
  
  return Math.round((utc1 - utc2) / (24 * 3600 * 1000));
}

/** Also used after daily reward claim so “streak” reflects opening the app / claiming. */
export async function applyStreak(userId: string): Promise<{ currentStreak: number }> {
  const u = await query(
    `SELECT last_played_at, current_streak, best_streak FROM users WHERE id = $1`,
    [userId]
  );
  if (u.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const row = u.rows[0] as {
    last_played_at: Date | null;
    current_streak: number;
    best_streak: number;
  };
  
  const now = new Date();
  let streak = row.current_streak;
  let shouldUpdate = true;

  if (!row.last_played_at) {
    streak = 1;
  } else {
    const diffDays = getDaysDifferenceIST(now, new Date(row.last_played_at));
    if (diffDays === 0) {
      /* same day */
      shouldUpdate = false;
    } else if (diffDays === 1) {
      streak = row.current_streak + 1;
    } else {
      streak = 1;
    }
  }

  if (shouldUpdate) {
    const best = Math.max(row.best_streak, streak);
    await query(
      `UPDATE users SET current_streak = $2, best_streak = $3, last_played_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [userId, streak, best]
    );
  }
  return { currentStreak: streak };
}

export class QuizService {
  async getQuestions(categoryId: string, difficulty: string, count = 10, aiIdentityKey?: string) {
    if (aiIdentityKey && aiIdentityKey.startsWith('u:')) {
      const userId = aiIdentityKey.substring(2);
      await redisClient.set(`active_quiz_session:${userId}`, categoryId, { EX: 600 });
    }

    const userId = aiIdentityKey && aiIdentityKey.startsWith('u:') ? aiIdentityKey.substring(2) : null;
    let playedIds: string[] = [];

    // Fetch user's played questions in the last 30 days
    if (userId) {
      try {
        const history = await query<{ qid: string }>(
          `SELECT DISTINCT unnest(question_ids) as qid 
           FROM quiz_sessions 
           WHERE user_id = $1 AND completed_at >= NOW() - INTERVAL '30 days'`,
          [userId]
        );
        playedIds = history.rows.map(r => String(r.qid));
      } catch (err) {
        logger.warn(`Failed to fetch play history for user ${userId}: ${err}`);
      }
    }

    const cacheKey = `quiz:cat:${categoryId}:diff:${difficulty}`;
    const hit = await getCache<Record<string, unknown>[]>(cacheKey);
    if (hit && hit.length >= count) {
      const filtered = userId && playedIds.length > 0
        ? hit.filter(q => !playedIds.includes(String(q.id)))
        : hit;
      if (filtered.length >= count) {
        return shuffle(filtered).slice(0, count);
      }
    }

    let rows: Record<string, unknown>[] = [];
    if (userId && playedIds.length > 0) {
      const db = await query(
        `SELECT * FROM questions
         WHERE category_id = $1 AND difficulty = $2 AND is_active = true
           AND id NOT IN (SELECT unnest($4::uuid[]))
         ORDER BY RANDOM()
         LIMIT $3`,
        [categoryId, difficulty, count, playedIds]
      );
      rows = db.rows as Record<string, unknown>[];
    } else {
      const db = await query(
        `SELECT * FROM questions
         WHERE category_id = $1 AND difficulty = $2 AND is_active = true
         ORDER BY RANDOM()
         LIMIT $3`,
        [categoryId, difficulty, count]
      );
      rows = db.rows as Record<string, unknown>[];
    }

    // Fallback if 30-day filter returned fewer questions than needed
    if (rows.length < count) {
      const remaining = count - rows.length;
      const excludeIds = rows.map(r => String(r.id));
      
      const dbFallback = await query(
        `SELECT * FROM questions
         WHERE category_id = $1 AND difficulty = $2 AND is_active = true
           ${excludeIds.length > 0 ? 'AND id NOT IN (SELECT unnest($4::uuid[]))' : ''}
         ORDER BY RANDOM()
         LIMIT $3`,
        excludeIds.length > 0 
          ? [categoryId, difficulty, remaining, excludeIds]
          : [categoryId, difficulty, remaining]
      );
      rows = [...rows, ...dbFallback.rows] as Record<string, unknown>[];
    }

    if (rows.length < count) {
      if (aiIdentityKey) {
        await aiQuotaService.consumeGenerationSlot(aiIdentityKey);
      }
      const cat = await query(`SELECT name FROM categories WHERE id = $1`, [categoryId]);
      if (cat.rows.length === 0) {
        throw new HttpError(404, 'Category not found');
      }
      const categoryName = (cat.rows[0] as { name: string }).name;
      const need = count - rows.length;
      const generated = await geminiService.generateQuestions(
        categoryName,
        difficulty,
        need,
        'en'
      );

      for (const g of generated) {
        const ins = await query(
          `INSERT INTO questions (
            category_id, question, option_a, option_b, option_c, option_d,
            correct_option, explanation, difficulty, language, source
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'en','ai')
          RETURNING *`,
          [
            categoryId,
            g.question,
            g.option_a,
            g.option_b,
            g.option_c,
            g.option_d,
            g.correct_option,
            g.explanation,
            difficulty,
          ]
        );
        rows.push(ins.rows[0] as Record<string, unknown>);
      }

      await query(
        `UPDATE categories SET question_count = (
          SELECT COUNT(*) FROM questions WHERE category_id = $1 AND is_active = true
        ) WHERE id = $1`,
        [categoryId]
      );
    }

    const mapped = rows.map((x) => rowToAppQuestion(x));
    await setCache(cacheKey, mapped, 3600);
    return shuffle(mapped).slice(0, count);
  }

  /** Same pool as solo quiz, order preserved for async friend challenges. */
  async getQuestionsOrderedForChallenge(
    categoryId: string,
    difficulty: string,
    count: number,
    aiIdentityKey?: string
  ): Promise<{ questions: Record<string, unknown>[]; questionIds: string[] }> {
    const questions = await this.getQuestions(categoryId, difficulty, count, aiIdentityKey);
    const questionIds = questions.map((q) => String((q as { id: string }).id));
    return { questions, questionIds };
  }

  async fetchQuestionsByIdsOrdered(questionIds: string[]): Promise<Record<string, unknown>[]> {
    if (questionIds.length === 0) {
      return [];
    }
    const qres = await query(
      `SELECT * FROM questions WHERE id = ANY($1::uuid[]) AND is_active = true`,
      [questionIds]
    );
    const byId = new Map<string, Record<string, unknown>>(
      (qres.rows as Record<string, unknown>[]).map((row) => [String(row.id), rowToAppQuestion(row)])
    );
    const out: Record<string, unknown>[] = [];
    for (const id of questionIds) {
      const m = byId.get(id);
      if (!m) {
        throw new HttpError(400, 'Challenge question not found');
      }
      out.push(m);
    }
    return out;
  }

  async submitQuiz(
    userId: string,
    body: {
      categoryId: string;
      answers: { questionId: string; selectedOption: string }[];
      timeTakenSeconds: number;
      isDailyChallenge?: boolean;
      practiceReview?: boolean;
      xpBoosterUsed?: boolean;
    }
  ) {
    const { categoryId, answers, timeTakenSeconds, isDailyChallenge, practiceReview, xpBoosterUsed } =
      body;
    if (!answers.length) {
      throw new HttpError(400, 'No answers');
    }
    if (answers.length > config.QUIZ_MAX_QUESTIONS_PER_SESSION) {
      throw new HttpError(400, 'Too many answers');
    }

    // Active session validation check
    const activeKey = `active_quiz_session:${userId}`;
    const active = await redisClient.get(activeKey);
    const expectedActive = isDailyChallenge ? 'daily' : (practiceReview ? 'practice' : categoryId);
    if (!active || active !== expectedActive) {
      await query(
        `INSERT INTO suspicious_activity_logs (user_id, activity_type, details)
         VALUES ($1, $2, $3)`,
        [
          userId,
          'BYPASS_SUBMIT',
          JSON.stringify({
            categoryId,
            timeTakenSeconds,
            answersCount: answers.length,
            activeSessionValue: active,
            expectedActiveValue: expectedActive,
          }),
        ]
      );
      throw new HttpError(400, 'Suspicious activity detected (Invalid or expired active session)');
    }
    await redisClient.del(activeKey);

    // Speed hack timing check
    const speed = timeTakenSeconds / answers.length;
    if (speed < 0.8) {
      await query(
        `INSERT INTO suspicious_activity_logs (user_id, activity_type, details)
         VALUES ($1, $2, $3)`,
        [
          userId,
          'SPEED_HACK',
          JSON.stringify({
            categoryId,
            timeTakenSeconds,
            questionsCount: answers.length,
            speedSecondsPerQuestion: speed,
          }),
        ]
      );
      throw new HttpError(400, 'Suspicious activity detected (Speed Hack)');
    }

    const catRow = await query(`SELECT id FROM categories WHERE id = $1 AND is_active = true`, [categoryId]);
    if (catRow.rows.length === 0) {
      throw new HttpError(400, 'Invalid category');
    }

    const ids = answers.map((a) => a.questionId);
    const qres = await query(
      `SELECT id, correct_option, category_id FROM questions WHERE id = ANY($1::uuid[])`,
      [ids]
    );
    const map = new Map(
      qres.rows.map((r) => {
        const row = r as { id: string; correct_option: string };
        return [String(row.id), String(row.correct_option).toUpperCase()] as [string, string];
      })
    );
    const catMap = new Map(
      qres.rows.map((r) => {
        const row = r as { id: string; category_id: string };
        return [String(row.id), String(row.category_id)] as [string, string];
      })
    );

    const breakdown: {
      questionId: string;
      correct: boolean;
      selectedOption: string;
      correctOption: string;
    }[] = [];
    let correctCount = 0;
    for (const a of answers) {
      const co = map.get(a.questionId);
      if (!co) {
        throw new HttpError(400, 'Invalid question id');
      }
      const ok = co === a.selectedOption.toUpperCase();
      if (ok) correctCount += 1;
      breakdown.push({
        questionId: a.questionId,
        correct: ok,
        selectedOption: a.selectedOption,
        correctOption: co,
      });
    }

    await applyMistakesFromBreakdown(
      userId,
      breakdown.map((b) => ({ questionId: b.questionId, correct: b.correct })),
      catMap
    );

    const scoreMultiplier = xpBoosterUsed
      ? await (async () => {
          const { consumePowerUp } = await import('../profile/shop.service');
          await consumePowerUp(userId, 'xp_booster');
          return 2;
        })()
      : 1;
    const score = correctCount * config.QUIZ_SCORE_PER_CORRECT * scoreMultiplier;
    const totalQuestions = answers.length;

    await query(
      `INSERT INTO quiz_sessions (
        user_id, category_id, total_questions, correct_answers, score, time_taken_seconds, is_daily_challenge, is_practice_review, question_ids
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::uuid[])`,
      [
        userId,
        categoryId,
        totalQuestions,
        correctCount,
        score,
        timeTakenSeconds,
        !!isDailyChallenge,
        !!practiceReview,
        ids,
      ]
    );

    if (!practiceReview) {
      await query(`UPDATE users SET total_score = total_score + $2, updated_at = NOW() WHERE id = $1`, [
        userId,
        score,
      ]);
      await applyStreak(userId);
      await leaderboardService.updateLeaderboard(userId, score);
      for (const qid of ids) {
        await query(`UPDATE questions SET play_count = play_count + 1 WHERE id = $1`, [qid]);
      }
    }

    const u = await query(`SELECT total_score, current_streak FROM users WHERE id = $1`, [userId]);
    const urow = u.rows[0] as { total_score: number; current_streak: number };

    await deleteCache(`stats:category:${userId}`);

    if (!isDailyChallenge && !practiceReview) {
      await consumeOneLifeAfterQuiz(userId);
    }

    return {
      score,
      correctCount,
      totalQuestions,
      newTotalScore: Number(urow.total_score),
      currentStreak: Number(urow.current_streak),
      breakdown,
      practiceReview: !!practiceReview,
    };
  }

  /** Matches Flutter `QuizRemoteDataSource.submitScoreRemote` — summary score only. */
  async submitScore(
    userId: string,
    body: {
      categoryId: string;
      score: number;
      correctCount: number;
      totalQuestions: number;
      isDailyChallenge?: boolean;
    }
  ) {
    const { categoryId, score, correctCount, totalQuestions, isDailyChallenge } = body;
    if (totalQuestions < 1 || correctCount < 0 || score < 0) {
      throw new HttpError(400, 'Invalid score payload');
    }
    if (correctCount > totalQuestions) {
      throw new HttpError(400, 'correctCount cannot exceed totalQuestions');
    }
    if (totalQuestions > config.QUIZ_MAX_QUESTIONS_PER_SESSION) {
      throw new HttpError(400, 'Invalid totalQuestions');
    }
    const expectedScore = correctCount * config.QUIZ_SCORE_PER_CORRECT;
    if (score !== expectedScore) {
      throw new HttpError(400, 'Score does not match correct count');
    }

    // Active session validation check
    const activeKey = `active_quiz_session:${userId}`;
    const active = await redisClient.get(activeKey);
    const expectedActive = isDailyChallenge ? 'daily' : categoryId;
    if (!active || active !== expectedActive) {
      await query(
        `INSERT INTO suspicious_activity_logs (user_id, activity_type, details)
         VALUES ($1, $2, $3)`,
        [
          userId,
          'BYPASS_SUBMIT',
          JSON.stringify({
            categoryId,
            score,
            correctCount,
            totalQuestions,
            activeSessionValue: active,
            expectedActiveValue: expectedActive,
            route: 'submitScore',
          }),
        ]
      );
      throw new HttpError(400, 'Suspicious activity detected (Invalid or expired active session)');
    }
    await redisClient.del(activeKey);

    const catRow = await query(`SELECT id FROM categories WHERE id = $1 AND is_active = true`, [categoryId]);
    if (catRow.rows.length === 0) {
      throw new HttpError(400, 'Invalid category');
    }

    await query(
      `INSERT INTO quiz_sessions (user_id, category_id, total_questions, correct_answers, score, time_taken_seconds, is_daily_challenge)
       VALUES ($1,$2,$3,$4,$5,0,$6)`,
      [userId, categoryId, totalQuestions, correctCount, score, !!isDailyChallenge]
    );

    await query(`UPDATE users SET total_score = total_score + $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      score,
    ]);

    const streakResult = await applyStreak(userId);
    await leaderboardService.updateLeaderboard(userId, score);

    const u = await query(`SELECT total_score, current_streak FROM users WHERE id = $1`, [userId]);
    const row = u.rows[0] as { total_score: number; current_streak: number };

    await deleteCache(`stats:category:${userId}`);

    if (!isDailyChallenge) {
      await consumeOneLifeAfterQuiz(userId);
    }

    return {
      success: true,
      newTotalScore: row.total_score,
      currentStreak: streakResult.currentStreak,
    };
  }

  /**
   * Builds today's shared daily set (AI + DB), caches in Redis for 24h.
   * Same questions for all users on a given calendar day (server date).
   */
  async ensureDailyQuestionsCached(): Promise<Record<string, unknown>[]> {
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `daily:${today}`;
    const cached = await getCache<Record<string, unknown>[]>(cacheKey);
    if (cached && cached.length >= 5) {
      return cached;
    }

    const lockKey = `daily:build:${today}`;
    const LOCK_TTL = 300; // 5 minutes (increased from 120s)
    const acquired = await redisClient.set(lockKey, '1', { NX: true, EX: LOCK_TTL });
    if (!acquired) {
      // Wait for the other instance to finish (up to 20 seconds)
      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise<void>((r) => setTimeout(r, 500));
        const retry = await getCache<Record<string, unknown>[]>(cacheKey);
        if (retry && retry.length >= 5) {
          return retry;
        }
      }
      throw new HttpError(503, 'Daily challenge is loading, please try again shortly.');
    }

    // Heartbeat interval to keep lock alive during long AI generation
    const heartbeat = setInterval(async () => {
      try {
        await redisClient.expire(lockKey, LOCK_TTL);
      } catch (e) {
        logger.warn('Daily challenge lock heartbeat failed', { error: e instanceof Error ? e.message : String(e) });
      }
    }, 60000); // Refresh lock every 60 seconds

    try {
      const again = await getCache<Record<string, unknown>[]>(cacheKey);
      if (again && again.length >= 5) {
        return again;
      }

      const cat = await query(
        `SELECT id, name FROM categories WHERE is_active = true ORDER BY sort_order ASC, name ASC LIMIT 1`
      );
      if (cat.rows.length === 0) {
        throw new HttpError(404, 'No categories');
      }
      const c = cat.rows[0] as { id: string; name: string };
      
      logger.info(`Generating daily challenge for ${today}`, { category: c.name });
      const generated = await geminiService.generateQuestions(c.name, 'medium', 5, 'en');
      
      const stored: Record<string, unknown>[] = [];
      for (const g of generated) {
        const ins = await query(
          `INSERT INTO questions (
            category_id, question, option_a, option_b, option_c, option_d,
            correct_option, explanation, difficulty, language, source
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'medium','en','ai')
          RETURNING *`,
          [c.id, g.question, g.option_a, g.option_b, g.option_c, g.option_d, g.correct_option, g.explanation]
        );
        stored.push(rowToAppQuestion(ins.rows[0] as Record<string, unknown>));
      }
      await setCache(cacheKey, stored, 86400);
      logger.info(`Daily challenge cached successfully for ${today}`, { questionCount: stored.length });
      return stored;
    } finally {
      clearInterval(heartbeat);
      await redisClient.del(lockKey);
    }
  }

  /** Non-throwing: run on server start or cron so first user doesn't wait on cold AI. */
  async warmDailyChallengeCache(): Promise<void> {
    const apiKey = await geminiService.getApiKey();
    if (!apiKey) {
      logger.warn('Daily challenge warm skipped: GEMINI_API_KEY not set');
      return;
    }
    try {
      await this.ensureDailyQuestionsCached();
      logger.info('Daily challenge cache ready for today');
    } catch (e) {
      logger.warn(`Daily challenge warm failed: ${e}`);
    }
  }

  /** Today's completed daily challenge session id, if any (server calendar day). */
  private async findTodayDailySessionId(userId: string): Promise<string | null> {
    const done = await query(
      `SELECT id FROM quiz_sessions WHERE user_id = $1 AND is_daily_challenge = true AND completed_at::date = CURRENT_DATE LIMIT 1`,
      [userId]
    );
    return done.rows.length > 0 ? String((done.rows[0] as { id: unknown }).id) : null;
  }

  /** Lightweight poll for home / banners — no question payload. */
  async getDailyChallengeStatus(userId: string): Promise<{ alreadyCompleted: boolean }> {
    const sid = await this.findTodayDailySessionId(userId);
    return { alreadyCompleted: sid != null };
  }

  async getDailyChallenge(userId: string) {
    const completedId = await this.findTodayDailySessionId(userId);
    if (completedId != null) {
      return {
        alreadyCompleted: true,
        completedAt: completedId,
      };
    }

    const questions = await this.ensureDailyQuestionsCached();
    await redisClient.set(`active_quiz_session:${userId}`, 'daily', { EX: 600 });
    return { questions };
  }

  async getHistory(userId: string, page = 1, limit = 10) {
    // Enforce pagination limits to prevent DoS
    const safeLimit = Math.min(Math.max(1, limit), 100); // Max 100 items per page
    const safePage = Math.max(1, page);
    const offset = (safePage - 1) * safeLimit;
    
    const r = await query(
      `SELECT qs.*, c.name AS category_name
       FROM quiz_sessions qs
       LEFT JOIN categories c ON c.id = qs.category_id
       WHERE qs.user_id = $1 AND qs.is_practice_review = false
       ORDER BY qs.completed_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, safeLimit, offset]
    );
    const c = await query(
      `SELECT COUNT(*)::int AS n FROM quiz_sessions WHERE user_id = $1 AND is_practice_review = false`,
      [userId]
    );
    const total = (c.rows[0] as { n: number }).n;
    const items = (r.rows as Record<string, unknown>[]).map((row) => {
      const completed = row.completed_at;
      return {
        id: String(row.id),
        categoryId: row.category_id != null ? String(row.category_id) : null,
        categoryName: row.category_name != null ? String(row.category_name) : null,
        score: Number(row.score ?? 0),
        correctCount: Number(row.correct_answers ?? 0),
        totalQuestions: Number(row.total_questions ?? 0),
        timeTakenSeconds: Number(row.time_taken_seconds ?? 0),
        isDailyChallenge: !!row.is_daily_challenge,
        completedAt: completed ? new Date(completed as string | Date).toISOString() : null,
      };
    });
    return { items, total, page: safePage, limit: safeLimit };
  }

  /**
   * Aggregates from quiz_sessions — weakest categories first (for AI / “focus” UX).
   */
  async getCategoryStats(userId: string) {
    const cacheKey = `stats:category:${userId}`;
    const cached = await getCache<{
      categories: {
        categoryId: string;
        categoryName: string | null;
        sessionsPlayed: number;
        questionsAnswered: number;
        correctAnswers: number;
        accuracy: number;
        suggestedDifficulty: 'easy' | 'medium' | 'hard';
      }[];
    }>(cacheKey);
    if (cached) {
      return cached;
    }

    const r = await query(
      `SELECT qs.category_id AS "categoryId",
              c.name AS "categoryName",
              COUNT(*)::int AS "sessionsPlayed",
              COALESCE(SUM(qs.total_questions), 0)::int AS "questionsAnswered",
              COALESCE(SUM(qs.correct_answers), 0)::int AS "correctAnswers"
       FROM quiz_sessions qs
       LEFT JOIN categories c ON c.id = qs.category_id
       WHERE qs.user_id = $1::uuid AND qs.category_id IS NOT NULL AND qs.is_practice_review = false
       GROUP BY qs.category_id, c.name
       HAVING COALESCE(SUM(qs.total_questions), 0) > 0
       ORDER BY
         (COALESCE(SUM(qs.correct_answers), 0)::double precision
           / NULLIF(SUM(qs.total_questions), 0)::double precision) ASC NULLS LAST,
         COUNT(*) DESC`,
      [userId]
    );
    type Row = {
      categoryId: string;
      categoryName: string | null;
      sessionsPlayed: number;
      questionsAnswered: number;
      correctAnswers: number;
    };
    const rows = r.rows as Row[];
    const out = {
      categories: rows.map((row) => {
        const qa = Number(row.questionsAnswered);
        const cor = Number(row.correctAnswers);
        const accuracy = qa > 0 ? Math.round((cor / qa) * 10000) / 100 : 0;
        return {
          categoryId: row.categoryId,
          categoryName: row.categoryName,
          sessionsPlayed: Number(row.sessionsPlayed),
          questionsAnswered: qa,
          correctAnswers: cor,
          accuracy,
          suggestedDifficulty: suggestedDifficultyFromAccuracy(accuracy),
        };
      }),
    };
    await setCache(cacheKey, out, 90);
    return out;
  }

  async getMistakesCount(userId: string): Promise<number> {
    const r = await query(
      `SELECT COUNT(*)::int AS c FROM user_question_mistakes WHERE user_id = $1`,
      [userId]
    );
    return Number((r.rows[0] as { c: number }).c);
  }

  /**
   * Wrong-answer pool for “practice mistakes” — picks the category with the most mistakes, then random questions.
   */
  async getPracticeMistakes(userId: string, limit = 10) {
    // Enforce max limit (use smaller of config limit or 50)
    const maxAllowed = Math.min(config.QUIZ_MAX_QUESTIONS_PER_SESSION, 50);
    const cap = Math.min(maxAllowed, Math.max(1, limit));
    const countR = await query(
      `SELECT COUNT(*)::int AS c FROM user_question_mistakes WHERE user_id = $1`,
      [userId]
    );
    const total = Number((countR.rows[0] as { c: number }).c);
    if (total === 0) {
      return { categoryId: null as string | null, mistakeCount: 0, questions: [] as Record<string, unknown>[] };
    }

    const catR = await query(
      `SELECT category_id FROM user_question_mistakes WHERE user_id = $1
       GROUP BY category_id
       ORDER BY COUNT(*) DESC, MAX(last_wrong_at) DESC
       LIMIT 1`,
      [userId]
    );
    const categoryId = String((catR.rows[0] as { category_id: string }).category_id);

    const idR = await query(
      `SELECT m.question_id FROM user_question_mistakes m
       INNER JOIN questions q ON q.id = m.question_id AND q.is_active = true
       WHERE m.user_id = $1 AND m.category_id = $2
       ORDER BY RANDOM()
       LIMIT $3`,
      [userId, categoryId, cap]
    );
    const ids = idR.rows.map((row) => String((row as { question_id: string }).question_id));
    if (ids.length === 0) {
      return { categoryId, mistakeCount: total, questions: [] as Record<string, unknown>[] };
    }

    const questions = await this.fetchQuestionsByIdsOrdered(ids);
    await redisClient.set(`active_quiz_session:${userId}`, 'practice', { EX: 600 });
    return { categoryId, mistakeCount: total, questions };
  }

  async explainQuestion(userId: string, questionId: string, method?: 'gems' | 'ad') {
    const userRes = await query(`SELECT is_premium, gems FROM users WHERE id = $1`, [userId]);
    if (userRes.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    const user = userRes.rows[0] as { is_premium: boolean; gems: number };
    let newGems = user.gems;

    if (!user.is_premium) {
      if (method === 'gems') {
        if (user.gems < 5) {
          throw new HttpError(400, 'Insufficient gems. You need 5 gems to unlock this explanation.');
        }
        await query(`UPDATE users SET gems = gems - 5, updated_at = NOW() WHERE id = $1`, [userId]);
        newGems = user.gems - 5;
      } else if (method === 'ad') {
        // Ad verified, no deduction
      } else {
        throw new HttpError(400, 'Please select a method (gems or ad) to unlock this explanation.');
      }
    }

    const qres = await query(
      `SELECT question, option_a, option_b, option_c, option_d, correct_option, explanation FROM questions WHERE id = $1`,
      [questionId]
    );
    if (qres.rows.length === 0) {
      throw new HttpError(404, 'Question not found');
    }
    const question = qres.rows[0] as {
      question: string;
      option_a: string;
      option_b: string;
      option_c: string;
      option_d: string;
      correct_option: string;
      explanation: string | null;
    };

    let explanation = question.explanation;
    if (!explanation || explanation.trim().length < 30) {
      explanation = await geminiService.generateExplanation(
        question.question,
        [question.option_a, question.option_b, question.option_c, question.option_d],
        question.correct_option
      );
      await query(`UPDATE questions SET explanation = $1 WHERE id = $2`, [explanation, questionId]);
    }

    return {
      success: true,
      explanation,
      gems: newGems,
      isPremium: user.is_premium,
    };
  }

  async reportQuestion(userId: string, questionId: string, reason: string): Promise<boolean> {
    const exists = await query(`SELECT id FROM questions WHERE id = $1`, [questionId]);
    if (exists.rows.length === 0) {
      throw new HttpError(404, 'Question not found');
    }
    await query(
      `INSERT INTO question_reports (question_id, user_id, reason) VALUES ($1, $2, $3)`,
      [questionId, userId, reason || 'unspecified']
    );
    return true;
  }
}

export const quizService = new QuizService();
