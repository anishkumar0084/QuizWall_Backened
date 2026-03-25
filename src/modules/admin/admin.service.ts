import { query } from '../../config/database';
import { HttpError } from '../../utils/httpError';
import { geminiService } from '../ai/gemini.service';

export class AdminService {
  async getDashboardStats() {
    const users = await query(`SELECT COUNT(*)::int AS c FROM users`);
    const questions = await query(`SELECT COUNT(*)::int AS c FROM questions WHERE is_active = true`);
    const sessionsToday = await query(
      `SELECT COUNT(*)::int AS c FROM quiz_sessions WHERE completed_at::date = CURRENT_DATE`
    );
    const dau = await query(
      `SELECT COUNT(DISTINCT user_id)::int AS c FROM quiz_sessions WHERE completed_at::date = CURRENT_DATE`
    );
    const newUsersWeek = await query(
      `SELECT COUNT(*)::int AS c FROM users WHERE created_at >= NOW() - INTERVAL '7 days'`
    );
    const topCat = await query(
      `SELECT c.name, SUM(qs.total_questions)::bigint AS play_count
       FROM quiz_sessions qs
       JOIN categories c ON c.id = qs.category_id
       GROUP BY c.id, c.name
       ORDER BY play_count DESC
       LIMIT 5`
    );
    const dauN = (dau.rows[0] as { c: number }).c;
    const recent = await query(
      `SELECT qs.id, qs.user_id, u.name AS user_name, c.name AS category_name,
              qs.score, qs.total_questions, qs.completed_at
       FROM quiz_sessions qs
       JOIN users u ON u.id = qs.user_id
       LEFT JOIN categories c ON c.id = qs.category_id
       ORDER BY qs.completed_at DESC
       LIMIT 10`
    );
    return {
      totalUsers: (users.rows[0] as { c: number }).c,
      dau: dauN,
      dailyActiveUsers: dauN,
      totalQuestions: (questions.rows[0] as { c: number }).c,
      totalSessionsToday: (sessionsToday.rows[0] as { c: number }).c,
      quizSessionsToday: (sessionsToday.rows[0] as { c: number }).c,
      newUsersThisWeek: (newUsersWeek.rows[0] as { c: number }).c,
      topCategories: topCat.rows,
      revenueEstimate: dauN * 0.001,
      revenueEstimateUsd: dauN * 0.001,
      recentActivity: recent.rows,
    };
  }

  async getAllCategories() {
    const r = await query(
      `SELECT id, name, name_hindi, description, icon, color, is_active,
              question_count, sort_order, created_at
       FROM categories
       ORDER BY sort_order ASC, name ASC`
    );
    return r.rows.map((row) => {
      const rec = row as Record<string, unknown>;
      return {
        id: rec.id as string,
        name: rec.name as string,
        nameHindi: (rec.name_hindi as string | null) ?? null,
        description: (rec.description as string | null) ?? null,
        icon: (rec.icon as string | null) ?? null,
        color: (rec.color as string | null) ?? null,
        isActive: Boolean(rec.is_active),
        questionCount: Number(rec.question_count),
        sortOrder: Number(rec.sort_order),
        createdAt: rec.created_at ? new Date(rec.created_at as Date).toISOString() : null,
      };
    });
  }

  async getUsers(page = 1, limit = 20, search = '') {
    const offset = (page - 1) * limit;
    const term = `%${search}%`;
    const r = await query(
      `SELECT u.id, u.name, u.email, u.role, u.is_active, u.created_at,
              u.total_score, u.current_streak, u.last_played_at,
              COALESCE(lb.total_quizzes, 0)::int AS quiz_count
       FROM users u
       LEFT JOIN leaderboard lb ON lb.user_id = u.id
       WHERE u.name ILIKE $1 OR u.email ILIKE $1
       ORDER BY u.created_at DESC
       LIMIT $2 OFFSET $3`,
      [term, limit, offset]
    );
    const c = await query(
      `SELECT COUNT(*)::int AS n FROM users WHERE name ILIKE $1 OR email ILIKE $1`,
      [term]
    );
    return {
      items: r.rows,
      total: (c.rows[0] as { n: number }).n,
      page,
      limit,
    };
  }

  async toggleUser(userId: string) {
    const r = await query(
      `UPDATE users SET is_active = NOT is_active WHERE id = $1 RETURNING id, name, email, is_active`,
      [userId]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    return r.rows[0];
  }

  async generateAIQuestions(
    categoryId: string,
    count: number,
    difficulty: string,
    language: 'en' | 'hi'
  ) {
    const cat = await query(`SELECT name FROM categories WHERE id = $1`, [categoryId]);
    if (cat.rows.length === 0) {
      throw new HttpError(404, 'Category not found');
    }
    const name = (cat.rows[0] as { name: string }).name;
    const generated = await geminiService.generateQuestions(name, difficulty, count, language);
    const inserted: Record<string, unknown>[] = [];
    for (const g of generated) {
      const ins = await query(
        `INSERT INTO questions (
          category_id, question, option_a, option_b, option_c, option_d,
          correct_option, explanation, difficulty, language, source
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ai')
        RETURNING id`,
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
          language,
        ]
      );
      inserted.push(ins.rows[0] as Record<string, unknown>);
    }
    await query(
      `UPDATE categories SET question_count = (
        SELECT COUNT(*) FROM questions WHERE category_id = $1 AND is_active = true
      ) WHERE id = $1`,
      [categoryId]
    );
    return { generated: inserted.length, questionIds: inserted.map((x) => x.id) };
  }

  async getQuestions(categoryId: string, page = 1, limit = 20, difficulty?: string) {
    const offset = (page - 1) * limit;
    if (difficulty) {
      const r = await query(
        `SELECT * FROM questions WHERE category_id = $1 AND is_active = true AND difficulty = $4
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [categoryId, limit, offset, difficulty]
      );
      const c = await query(
        `SELECT COUNT(*)::int AS n FROM questions
         WHERE category_id = $1 AND is_active = true AND difficulty = $2`,
        [categoryId, difficulty]
      );
      return { items: r.rows, total: (c.rows[0] as { n: number }).n, page, limit };
    }
    const r = await query(
      `SELECT * FROM questions WHERE category_id = $1 AND is_active = true
       ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [categoryId, limit, offset]
    );
    const c = await query(
      `SELECT COUNT(*)::int AS n FROM questions WHERE category_id = $1 AND is_active = true`,
      [categoryId]
    );
    return { items: r.rows, total: (c.rows[0] as { n: number }).n, page, limit };
  }

  async deleteQuestion(questionId: string) {
    const r = await query(
      `UPDATE questions SET is_active = false WHERE id = $1 RETURNING id`,
      [questionId]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Question not found');
    }
    return { id: questionId, deleted: true };
  }
}

export const adminService = new AdminService();
