import { Prisma } from '@prisma/client';
import { query } from '../../config/database';
import { prisma } from '../../config/prisma';
import { HttpError } from '../../utils/httpError';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';
import { invalidateLeaderboardCaches } from '../leaderboard/leaderboard.service';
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
    const rows = await prisma.categories.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        nameHindi: true,
        description: true,
        icon: true,
        color: true,
        isActive: true,
        questionCount: true,
        sortOrder: true,
        createdAt: true,
        goalSlug: true,
      },
    });
    return rows.map((rec) => ({
      id: rec.id,
      name: rec.name,
      nameHindi: rec.nameHindi,
      description: rec.description,
      icon: rec.icon,
      color: rec.color,
      isActive: rec.isActive,
      questionCount: rec.questionCount,
      sortOrder: rec.sortOrder,
      createdAt: rec.createdAt.toISOString(),
      goalSlug: rec.goalSlug,
    }));
  }

  async listStudyGoals() {
    const rows = await prisma.study_goals.findMany({
      orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
    });
    return rows.map((rec) => ({
      slug: rec.slug,
      name: rec.name,
      nameHindi: rec.nameHindi,
      description: rec.description,
      isActive: rec.isActive,
      sortOrder: rec.sortOrder,
      createdAt: rec.createdAt.toISOString(),
    }));
  }

  async patchStudyGoal(
    slug: string,
    patch: { name?: string; nameHindi?: string | null; description?: string | null; isActive?: boolean; sortOrder?: number }
  ) {
    const key = slug.trim().toLowerCase();
    const data: Prisma.study_goalsUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.nameHindi !== undefined) data.nameHindi = patch.nameHindi;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.isActive !== undefined) data.isActive = patch.isActive;
    if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder;
    if (Object.keys(data).length === 0) {
      throw new HttpError(400, 'No fields to update');
    }
    try {
      const rec = await prisma.study_goals.update({
        where: { slug: key },
        data,
      });
      return {
        slug: rec.slug,
        name: rec.name,
        nameHindi: rec.nameHindi,
        description: rec.description,
        isActive: rec.isActive,
        sortOrder: rec.sortOrder,
        createdAt: rec.createdAt.toISOString(),
      };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new HttpError(404, 'Study goal not found');
      }
      throw e;
    }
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

  /** Paginated friend async challenges (support / debug). */
  async listFriendChallenges(page = 1, limit = 20, search = '') {
    const offset = (page - 1) * limit;
    const term = search.trim();
    const mapRow = (row: Record<string, unknown>) => ({
      id: row.id as string,
      inviteCode: row.invite_code as string,
      categoryId: row.category_id as string,
      categoryName: row.category_name as string,
      difficulty: row.difficulty as string,
      questionCount: Number(row.question_count ?? 0),
      creatorId: row.creator_id as string,
      creatorName: row.creator_name as string,
      creatorEmail: row.creator_email as string,
      opponentId: (row.opponent_id as string | null) ?? null,
      opponentName: (row.opponent_name as string | null) ?? null,
      opponentEmail: (row.opponent_email as string | null) ?? null,
      creatorScore: row.creator_score != null ? Number(row.creator_score) : null,
      creatorCorrect: row.creator_correct != null ? Number(row.creator_correct) : null,
      creatorSubmittedAt: row.creator_submitted_at
        ? new Date(row.creator_submitted_at as Date).toISOString()
        : null,
      opponentScore: row.opponent_score != null ? Number(row.opponent_score) : null,
      opponentCorrect: row.opponent_correct != null ? Number(row.opponent_correct) : null,
      opponentSubmittedAt: row.opponent_submitted_at
        ? new Date(row.opponent_submitted_at as Date).toISOString()
        : null,
      expiresAt: new Date(row.expires_at as Date).toISOString(),
      createdAt: new Date(row.created_at as Date).toISOString(),
    });

    if (term) {
      const t = `%${term}%`;
      const r = await query(
        `SELECT f.id, f.invite_code, f.creator_id, f.opponent_id, f.category_id,
                f.difficulty, array_length(f.question_ids, 1)::int AS question_count,
                f.creator_score, f.creator_correct, f.creator_submitted_at,
                f.opponent_score, f.opponent_correct, f.opponent_submitted_at,
                f.expires_at, f.created_at,
                c.name AS category_name,
                uc.name AS creator_name, uc.email AS creator_email,
                uo.name AS opponent_name, uo.email AS opponent_email
         FROM friend_quiz_challenges f
         JOIN categories c ON c.id = f.category_id
         JOIN users uc ON uc.id = f.creator_id
         LEFT JOIN users uo ON uo.id = f.opponent_id
         WHERE f.invite_code ILIKE $1 OR uc.email ILIKE $1 OR uc.name ILIKE $1
         ORDER BY f.created_at DESC
         LIMIT $2 OFFSET $3`,
        [t, limit, offset]
      );
      const c = await query(
        `SELECT COUNT(*)::int AS n
         FROM friend_quiz_challenges f
         JOIN users uc ON uc.id = f.creator_id
         WHERE f.invite_code ILIKE $1 OR uc.email ILIKE $1 OR uc.name ILIKE $1`,
        [t]
      );
      return {
        items: r.rows.map((row) => mapRow(row as Record<string, unknown>)),
        total: (c.rows[0] as { n: number }).n,
        page,
        limit,
      };
    }

    const r = await query(
      `SELECT f.id, f.invite_code, f.creator_id, f.opponent_id, f.category_id,
              f.difficulty, array_length(f.question_ids, 1)::int AS question_count,
              f.creator_score, f.creator_correct, f.creator_submitted_at,
              f.opponent_score, f.opponent_correct, f.opponent_submitted_at,
              f.expires_at, f.created_at,
              c.name AS category_name,
              uc.name AS creator_name, uc.email AS creator_email,
              uo.name AS opponent_name, uo.email AS opponent_email
       FROM friend_quiz_challenges f
       JOIN categories c ON c.id = f.category_id
       JOIN users uc ON uc.id = f.creator_id
       LEFT JOIN users uo ON uo.id = f.opponent_id
       ORDER BY f.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    const c = await query(`SELECT COUNT(*)::int AS n FROM friend_quiz_challenges`, []);
    return {
      items: r.rows.map((row) => mapRow(row as Record<string, unknown>)),
      total: (c.rows[0] as { n: number }).n,
      page,
      limit,
    };
  }

  /** Support: adjust display name / study goal, or clear Cloudinary.avatar URL safely. */
  async patchUserProfileSupport(
    userId: string,
    patch: { name?: string; targetExam?: string; clearAvatar?: boolean }
  ) {
    const id = userId.trim();
    if (!id) {
      throw new HttpError(400, 'user id required');
    }
    const exists = await query(`SELECT id FROM users WHERE id = $1`, [id]);
    if (exists.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }

    const clauses: string[] = [];
    const vals: unknown[] = [];

    if (patch.clearAvatar === true) {
      clauses.push('avatar = NULL');
    }

    if (patch.name !== undefined) {
      const nm = patch.name.trim();
      if (nm.length < 2 || nm.length > 80) {
        throw new HttpError(400, 'name must be 2–80 characters');
      }
      vals.push(nm);
      clauses.push(`name = $${vals.length}`);
    }

    let examInvalidate = false;
    if (patch.targetExam !== undefined) {
      const te = patch.targetExam.trim();
      if (te.length < 1) {
        throw new HttpError(400, 'Invalid targetExam');
      }
      const slug = await normalizeStudyGoalSlug(te);
      vals.push(slug);
      clauses.push(`target_exam = $${vals.length}`);
      examInvalidate = true;
    }

    if (clauses.length === 0) {
      throw new HttpError(400, 'Provide name, targetExam, and/or clearAvatar');
    }

    clauses.push('updated_at = NOW()');

    vals.push(id);
    await query(`UPDATE users SET ${clauses.join(', ')} WHERE id = $${vals.length}`, vals);

    if (examInvalidate) {
      await invalidateLeaderboardCaches();
    }

    const row = await query(
      `SELECT id, name, email, avatar, target_exam, is_active, created_at FROM users WHERE id = $1`,
      [id]
    );
    return row.rows[0];
  }
}

export const adminService = new AdminService();
