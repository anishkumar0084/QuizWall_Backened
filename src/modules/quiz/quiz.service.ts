import { query } from '../../config/database';
import { getCache, setCache } from '../../utils/cache.util';
import { HttpError } from '../../utils/httpError';
import { geminiService } from '../ai/gemini.service';
import { leaderboardService } from '../leaderboard/leaderboard.service';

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

async function applyStreak(userId: string): Promise<{ currentStreak: number }> {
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
  async getQuestions(categoryId: string, difficulty: string, count = 10) {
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

    let rows = db.rows as Record<string, unknown>[];

    if (rows.length < count) {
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

  async submitQuiz(
    userId: string,
    body: {
      categoryId: string;
      answers: { questionId: string; selectedOption: string }[];
      timeTakenSeconds: number;
      isDailyChallenge?: boolean;
    }
  ) {
    const { categoryId, answers, timeTakenSeconds, isDailyChallenge } = body;
    if (!answers.length) {
      throw new HttpError(400, 'No answers');
    }

    const ids = answers.map((a) => a.questionId);
    const qres = await query(
      `SELECT id, correct_option FROM questions WHERE id = ANY($1::uuid[])`,
      [ids]
    );
    const map = new Map(
      qres.rows.map((r) => [String((r as { id: string }).id), String((r as { correct_option: string }).correct_option)])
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

    const score = correctCount * 10;
    const totalQuestions = answers.length;

    await query(
      `INSERT INTO quiz_sessions (user_id, category_id, total_questions, correct_answers, score, time_taken_seconds, is_daily_challenge)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [userId, categoryId, totalQuestions, correctCount, score, timeTakenSeconds, !!isDailyChallenge]
    );

    await query(`UPDATE users SET total_score = total_score + $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      score,
    ]);

    const streakResult = await applyStreak(userId);
    await leaderboardService.updateLeaderboard(userId, score);

    for (const qid of ids) {
      await query(`UPDATE questions SET play_count = play_count + 1 WHERE id = $1`, [qid]);
    }

    const u = await query(`SELECT total_score FROM users WHERE id = $1`, [userId]);
    const newTotal = Number((u.rows[0] as { total_score: number }).total_score);

    return {
      score,
      correctCount,
      totalQuestions,
      newTotalScore: newTotal,
      currentStreak: streakResult.currentStreak,
      breakdown,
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
    }
  ) {
    const { categoryId, score, correctCount, totalQuestions } = body;
    if (totalQuestions < 1 || correctCount < 0 || score < 0) {
      throw new HttpError(400, 'Invalid score payload');
    }

    await query(
      `INSERT INTO quiz_sessions (user_id, category_id, total_questions, correct_answers, score, time_taken_seconds, is_daily_challenge)
       VALUES ($1,$2,$3,$4,$5,0,false)`,
      [userId, categoryId, totalQuestions, correctCount, score]
    );

    await query(`UPDATE users SET total_score = total_score + $2, updated_at = NOW() WHERE id = $1`, [
      userId,
      score,
    ]);

    const streakResult = await applyStreak(userId);
    await leaderboardService.updateLeaderboard(userId, score);

    const u = await query(`SELECT total_score, current_streak FROM users WHERE id = $1`, [userId]);
    const row = u.rows[0] as { total_score: number; current_streak: number };

    return {
      success: true,
      newTotalScore: row.total_score,
      currentStreak: streakResult.currentStreak,
    };
  }

  async getDailyChallenge(userId: string) {
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `daily:${today}`;
    const done = await query(
      `SELECT id FROM quiz_sessions WHERE user_id = $1 AND is_daily_challenge = true AND completed_at::date = CURRENT_DATE`,
      [userId]
    );
    if (done.rows.length > 0) {
      return {
        alreadyCompleted: true,
        completedAt: (done.rows[0] as { id: string }).id,
      };
    }

    let questions = await getCache<Record<string, unknown>[]>(cacheKey);
    if (!questions || questions.length < 5) {
      const cat = await query(`SELECT id, name FROM categories WHERE is_active = true ORDER BY sort_order LIMIT 1`);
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
      questions = stored;
      await setCache(cacheKey, questions, 86400);
    }

    return { questions };
  }

  async getHistory(userId: string, page = 1, limit = 10) {
    const offset = (page - 1) * limit;
    const r = await query(
      `SELECT qs.*, c.name AS category_name
       FROM quiz_sessions qs
       LEFT JOIN categories c ON c.id = qs.category_id
       WHERE qs.user_id = $1
       ORDER BY qs.completed_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    const c = await query(`SELECT COUNT(*)::int AS n FROM quiz_sessions WHERE user_id = $1`, [userId]);
    const total = (c.rows[0] as { n: number }).n;
    return { items: r.rows, total, page, limit };
  }
}

export const quizService = new QuizService();
