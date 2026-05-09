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

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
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
  const today = startOfDay(new Date());
  let streak = row.current_streak;
  const last = row.last_played_at ? startOfDay(new Date(row.last_played_at)) : null;

  if (!last) {
    streak = 1;
  } else {
    const diffDays = Math.round((today.getTime() - last.getTime()) / (24 * 3600 * 1000));
    if (diffDays === 0) {
      /* same day */
    } else if (diffDays === 1) {
      streak = row.current_streak + 1;
    } else {
      streak = 1;
    }
  }

  const best = Math.max(row.best_streak, streak);
  await query(
    `UPDATE users SET current_streak = $2, best_streak = $3, last_played_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [userId, streak, best]
  );
  return { currentStreak: streak };
}

export class QuizService {
  async getQuestions(categoryId: string, difficulty: string, count = 10, aiIdentityKey?: string) {
    const cacheKey = `quiz:cat:${categoryId}:diff:${difficulty}`;
    const hit = await getCache<Record<string, unknown>[]>(cacheKey);
    if (hit && hit.length >= count) {
      return shuffle(hit).slice(0, count);
    }

    const db = await query(
      `SELECT * FROM questions
       WHERE category_id = $1 AND difficulty = $2 AND is_active = true
       ORDER BY RANDOM()
       LIMIT $3`,
      [categoryId, difficulty, count]
    );

    const rows = db.rows as Record<string, unknown>[];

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
    }
  ) {
    const { categoryId, answers, timeTakenSeconds, isDailyChallenge, practiceReview } = body;
    if (!answers.length) {
      throw new HttpError(400, 'No answers');
    }
    if (answers.length > config.QUIZ_MAX_QUESTIONS_PER_SESSION) {
      throw new HttpError(400, 'Too many answers');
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

    const score = correctCount * config.QUIZ_SCORE_PER_CORRECT;
    const totalQuestions = answers.length;

    await query(
      `INSERT INTO quiz_sessions (
        user_id, category_id, total_questions, correct_answers, score, time_taken_seconds, is_daily_challenge, is_practice_review
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        userId,
        categoryId,
        totalQuestions,
        correctCount,
        score,
        timeTakenSeconds,
        !!isDailyChallenge,
        !!practiceReview,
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
    const acquired = await redisClient.set(lockKey, '1', { NX: true, EX: 120 });
    if (!acquired) {
      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise<void>((r) => setTimeout(r, 500));
        const retry = await getCache<Record<string, unknown>[]>(cacheKey);
        if (retry && retry.length >= 5) {
          return retry;
        }
      }
      throw new HttpError(503, 'Daily challenge is loading, please try again shortly.');
    }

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
      return stored;
    } finally {
      await redisClient.del(lockKey);
    }
  }

  /** Non-throwing: run on server start or cron so first user doesn't wait on cold AI. */
  async warmDailyChallengeCache(): Promise<void> {
    if (!config.GEMINI_API_KEY) {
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
    return { questions };
  }

  async getHistory(userId: string, page = 1, limit = 10) {
    const offset = (page - 1) * limit;
    const r = await query(
      `SELECT qs.*, c.name AS category_name
       FROM quiz_sessions qs
       LEFT JOIN categories c ON c.id = qs.category_id
       WHERE qs.user_id = $1 AND qs.is_practice_review = false
       ORDER BY qs.completed_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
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
    return { items, total, page, limit };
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
    const cap = Math.min(config.QUIZ_MAX_QUESTIONS_PER_SESSION, Math.max(1, limit));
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
    return { categoryId, mistakeCount: total, questions };
  }
}

export const quizService = new QuizService();
