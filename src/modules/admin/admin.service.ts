import { Prisma } from '@prisma/client';
import { pool, query } from '../../config/database';
import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { HttpError } from '../../utils/httpError';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';
import { invalidateLeaderboardCaches } from '../leaderboard/leaderboard.service';
import { geminiService } from '../ai/gemini.service';
import { sendNotificationToUser } from '../notifications/fcm-admin.service';

export class AdminService {
  async getDashboardStats() {
    const users = await query(`SELECT COUNT(*)::int AS c FROM users`);
    const questions = await query(`SELECT COUNT(*)::int AS c FROM questions WHERE is_active = true`);
    const aiQuestions = await query(`SELECT COUNT(*)::int AS c FROM questions WHERE source = 'ai'`);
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
      totalAiQuestions: (aiQuestions.rows[0] as { c: number }).c,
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

  async createStudyGoal(input: {
    slug: string;
    name: string;
    nameHindi?: string | null;
    description?: string | null;
    sortOrder?: number;
  }) {
    const slug = input.slug.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{1,30}$/.test(slug)) {
      throw new HttpError(400, 'Invalid slug');
    }
    try {
      const rec = await prisma.study_goals.create({
        data: {
          slug,
          name: input.name.trim(),
          nameHindi: input.nameHindi?.trim() || null,
          description: input.description?.trim() || null,
          sortOrder: input.sortOrder ?? 100,
          isActive: true,
        },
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
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new HttpError(409, 'Study goal slug already exists');
      }
      throw e;
    }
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
    // Enforce pagination limits
    const safeLimit = Math.min(Math.max(1, limit), 100); // Max 100 users per page
    const safePage = Math.max(1, page);
    const offset = (safePage - 1) * safeLimit;
    const term = `%${search}%`;
    
    const r = await query(
      `SELECT u.id, u.name, u.email, u.role, u.is_active, u.created_at,
              u.target_exam, u.total_score, u.current_streak, u.last_played_at,
              COALESCE(lb.total_quizzes, 0)::int AS quiz_count
       FROM users u
       LEFT JOIN leaderboard lb ON lb.user_id = u.id
       WHERE u.name ILIKE $1 OR u.email ILIKE $1
       ORDER BY u.created_at DESC
       LIMIT $2 OFFSET $3`,
      [term, safeLimit, offset]
    );
    const c = await query(
      `SELECT COUNT(*)::int AS n FROM users WHERE name ILIKE $1 OR email ILIKE $1`,
      [term]
    );
    return {
      items: r.rows,
      total: (c.rows[0] as { n: number }).n,
      page: safePage,
      limit: safeLimit,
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

  async getAdminLeaderboard(page = 1, limit = 25, targetExam = '', search = '') {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const safePage = Math.max(1, page);
    const offset = (safePage - 1) * safeLimit;

    const conditions: string[] = ['u.is_active = true'];
    const params: unknown[] = [];

    // Filter out bots and test users
    conditions.push(`NOT (
      u.role IN ('admin', 'test', 'tester')
      OR u.email ILIKE '%test%'
      OR u.email ILIKE '%example.com%'
      OR u.email = 'bot@nebulaquiz.com'
      OR u.name ILIKE '%test%'
      OR u.name ILIKE '%tester%'
      OR u.name ILIKE '%Load Player%'
    )`);

    if (targetExam && targetExam.toLowerCase() !== 'all') {
      params.push(targetExam.trim().toLowerCase());
      conditions.push(`LOWER(TRIM(u.target_exam)) = $${params.length}`);
    }

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }

    const whereClause = conditions.join(' AND ');

    const countSql = `
      SELECT COUNT(*)::int AS n
      FROM leaderboard lb
      INNER JOIN users u ON u.id = lb.user_id
      WHERE ${whereClause}
    `;
    const countRes = await query(countSql, params);
    const total = (countRes.rows[0] as { n: number })?.n || 0;

    params.push(safeLimit);
    const limitIdx = params.length;
    params.push(offset);
    const offsetIdx = params.length;

    const itemsSql = `
      WITH ranked AS (
        SELECT lb.user_id,
               u.name,
               u.email,
               u.target_exam,
               u.current_streak,
               u.gems,
               u.is_active,
               lb.total_score,
               lb.total_quizzes,
               lb.avg_score,
               lb.updated_at,
               ROW_NUMBER() OVER (ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC) AS rank
        FROM leaderboard lb
        INNER JOIN users u ON u.id = lb.user_id
        WHERE ${whereClause}
      )
      SELECT rank, user_id, name, email, target_exam, current_streak, gems, is_active,
             total_score, total_quizzes, avg_score, updated_at
      FROM ranked
      ORDER BY rank ASC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `;
    const itemsRes = await query(itemsSql, params);

    return {
      items: itemsRes.rows.map((row) => ({
        rank: Number(row.rank),
        userId: String(row.user_id),
        name: String(row.name),
        email: String(row.email),
        targetExam: String(row.target_exam || 'general'),
        currentStreak: Number(row.current_streak || 0),
        gems: Number(row.gems || 0),
        isActive: Boolean(row.is_active),
        totalScore: Number(row.total_score || 0),
        totalQuizzes: Number(row.total_quizzes || 0),
        avgScore: Number(row.avg_score || 0),
        updatedAt: row.updated_at,
      })),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  async rewardLeaderboardUser(userId: string, input: { gems?: number; bonusScore?: number; note?: string }) {
    const userRes = await query(`SELECT id, name, email, gems, total_score FROM users WHERE id = $1`, [userId]);
    if (userRes.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }

    const parsedGems = parseInt(String(input.gems ?? 0), 10);
    const parsedBonus = parseInt(String(input.bonusScore ?? 0), 10);
    const gemsToAdd = Number.isFinite(parsedGems) ? Math.max(0, parsedGems) : 0;
    const bonusScoreToAdd = Number.isFinite(parsedBonus) ? Math.max(0, parsedBonus) : 0;

    if (gemsToAdd === 0 && bonusScoreToAdd === 0) {
      throw new HttpError(400, 'Please specify gems or bonusScore greater than 0');
    }

    if (gemsToAdd > 0) {
      await query(`UPDATE users SET gems = COALESCE(gems, 0) + $1 WHERE id = $2`, [gemsToAdd, userId]);
    }

    if (bonusScoreToAdd > 0) {
      await query(`UPDATE users SET total_score = COALESCE(total_score, 0) + $1 WHERE id = $2`, [bonusScoreToAdd, userId]);
      await query(
        `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, updated_at)
         VALUES ($2, $1, 0, 0, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           total_score = COALESCE(leaderboard.total_score, 0) + $1,
           updated_at = NOW()`,
        [bonusScoreToAdd, userId]
      );
      await invalidateLeaderboardCaches();
    }

    try {
      const title = 'Leaderboard Reward! 🎁';
      const body = input.note?.trim() ||
        `Congratulations! You received ${gemsToAdd > 0 ? `${gemsToAdd} gems` : ''}${gemsToAdd > 0 && bonusScoreToAdd > 0 ? ' & ' : ''}${bonusScoreToAdd > 0 ? `${bonusScoreToAdd} bonus points` : ''} from QuizWala Admin!`;
      await sendNotificationToUser(userId, title, body, { route: '/home/leaderboard' });
    } catch {
      // Non-blocking notification
    }

    const updated = await query(
      `SELECT u.id, u.name, u.email, u.gems, u.total_score, lb.total_score AS leaderboard_score
       FROM users u
       LEFT JOIN leaderboard lb ON lb.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    );

    return updated.rows[0];
  }

  async resetLeaderboardUserScore(userId: string, reason?: string) {
    const userRes = await query(`SELECT id, name, email FROM users WHERE id = $1`, [userId]);
    if (userRes.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }

    await query(`UPDATE users SET total_score = 0 WHERE id = $1`, [userId]);
    await query(`UPDATE leaderboard SET total_score = 0, avg_score = 0, updated_at = NOW() WHERE user_id = $1`, [userId]);
    await invalidateLeaderboardCaches();
    logger.info('Admin reset leaderboard user score', { userId, reason: reason || 'unspecified' });

    return { success: true, userId, message: 'User score reset to 0 successfully' };
  }


  async deleteUser(userId: string) {
    const r = await query(
      `DELETE FROM users WHERE id = $1 RETURNING id, name, email`,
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

  async getQuestions(
    categoryId: string,
    page = 1,
    limit = 20,
    difficulty?: string,
    status: 'all' | 'active' | 'inactive' = 'all',
    search?: string
  ) {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const safePage = Math.max(1, page);
    const offset = (safePage - 1) * safeLimit;
    
    const conditions: string[] = ['category_id = $1'];
    const filterParams: unknown[] = [categoryId];

    if (status === 'active') {
      conditions.push('is_active = true');
    } else if (status === 'inactive') {
      conditions.push('is_active = false');
    }

    if (difficulty && difficulty !== 'all') {
      filterParams.push(difficulty);
      conditions.push(`difficulty = $${filterParams.length}`);
    }

    if (search && search.trim()) {
      filterParams.push(`%${search.trim()}%`);
      conditions.push(`question ILIKE $${filterParams.length}`);
    }

    const whereClause = conditions.join(' AND ');

    const countSql = `SELECT COUNT(*)::int AS n FROM questions WHERE ${whereClause}`;
    const c = await query(countSql, filterParams);

    const queryParams = [...filterParams, safeLimit, offset];
    const dataSql = `SELECT * FROM questions WHERE ${whereClause} ORDER BY is_active DESC, created_at DESC LIMIT $${queryParams.length - 1} OFFSET $${queryParams.length}`;
    const r = await query(dataSql, queryParams);
    return { items: r.rows, total: (c.rows[0] as { n: number }).n, page: safePage, limit: safeLimit };
  }

  private async syncCategoryQuestionCount(categoryId: string): Promise<void> {
    await query(
      `UPDATE categories SET question_count = (
        SELECT COUNT(*)::int FROM questions WHERE category_id = $1 AND is_active = true
      ) WHERE id = $1`,
      [categoryId]
    );
  }

  async createQuestion(input: {
    categoryId: string;
    question: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    correctOption: string;
    difficulty?: string;
    language?: string;
    explanation?: string | null;
  }) {
    const cat = await query(`SELECT id FROM categories WHERE id = $1`, [input.categoryId]);
    if (cat.rows.length === 0) {
      throw new HttpError(404, 'Category not found');
    }
    const difficulty = input.difficulty || 'medium';
    const language = input.language || 'en';
    const r = await query(
      `INSERT INTO questions (
        category_id, question, option_a, option_b, option_c, option_d,
        correct_option, explanation, difficulty, language, source, is_active
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'manual',true)
      RETURNING *`,
      [
        input.categoryId,
        input.question.trim(),
        input.optionA.trim(),
        input.optionB.trim(),
        input.optionC.trim(),
        input.optionD.trim(),
        input.correctOption.toUpperCase(),
        input.explanation?.trim() || null,
        difficulty,
        language,
      ]
    );
    await this.syncCategoryQuestionCount(input.categoryId);
    return r.rows[0];
  }

  async bulkCreateQuestions(input: {
    categoryId: string;
    questions: Array<{
      question: string;
      optionA: string;
      optionB: string;
      optionC: string;
      optionD: string;
      correctOption: string;
      difficulty?: string;
      language?: string;
      explanation?: string | null;
    }>;
  }): Promise<{ inserted: number; categoryId: string }> {
    const cat = await query(`SELECT id FROM categories WHERE id = $1`, [input.categoryId]);
    if (cat.rows.length === 0) {
      throw new HttpError(404, 'Category not found');
    }
    if (!Array.isArray(input.questions) || input.questions.length === 0) {
      throw new HttpError(400, 'Questions array must not be empty');
    }
    if (input.questions.length > 500) {
      throw new HttpError(400, 'Maximum 500 questions allowed per bulk upload batch');
    }

    const client = await pool.connect();
    let inserted = 0;
    try {
      await client.query('BEGIN');
      for (const q of input.questions) {
        const questionText = String(q.question || '').trim();
        const optA = String(q.optionA || '').trim();
        const optB = String(q.optionB || '').trim();
        const optC = String(q.optionC || '').trim();
        const optD = String(q.optionD || '').trim();
        const correct = String(q.correctOption || 'A').toUpperCase().trim();
        const diff = ['easy', 'hard'].includes(String(q.difficulty).toLowerCase())
          ? String(q.difficulty).toLowerCase()
          : 'medium';
        const lang = String(q.language || 'en').toLowerCase().trim();
        const exp = q.explanation ? String(q.explanation).trim() : null;

        if (!questionText || !optA || !optB || !optC || !optD || !['A', 'B', 'C', 'D'].includes(correct)) {
          continue;
        }

        await client.query(
          `INSERT INTO questions (
            category_id, question, option_a, option_b, option_c, option_d,
            correct_option, explanation, difficulty, language, source, is_active
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'csv_bulk',true)`,
          [input.categoryId, questionText, optA, optB, optC, optD, correct, exp, diff, lang]
        );
        inserted++;
      }
      await client.query(
        `UPDATE categories SET question_count = (
          SELECT COUNT(*)::int FROM questions WHERE category_id = $1 AND is_active = true
        ) WHERE id = $1`,
        [input.categoryId]
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    return { inserted, categoryId: input.categoryId };
  }

  async updateQuestion(
    questionId: string,
    patch: {
      categoryId?: string;
      question?: string;
      optionA?: string;
      optionB?: string;
      optionC?: string;
      optionD?: string;
      correctOption?: string;
      difficulty?: string;
      language?: string;
      explanation?: string | null;
    }
  ) {
    const cur = await query(`SELECT category_id FROM questions WHERE id = $1`, [questionId]);
    if (cur.rows.length === 0) {
      throw new HttpError(404, 'Question not found');
    }
    const oldCategoryId = (cur.rows[0] as { category_id: string }).category_id;
    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    const set = (col: string, val: unknown) => {
      fields.push(`${col} = $${i++}`);
      values.push(val);
    };
    if (patch.categoryId) set('category_id', patch.categoryId);
    if (patch.question !== undefined) set('question', patch.question.trim());
    if (patch.optionA !== undefined) set('option_a', patch.optionA.trim());
    if (patch.optionB !== undefined) set('option_b', patch.optionB.trim());
    if (patch.optionC !== undefined) set('option_c', patch.optionC.trim());
    if (patch.optionD !== undefined) set('option_d', patch.optionD.trim());
    if (patch.correctOption !== undefined) set('correct_option', patch.correctOption.toUpperCase());
    if (patch.difficulty !== undefined) set('difficulty', patch.difficulty);
    if (patch.language !== undefined) set('language', patch.language);
    if (patch.explanation !== undefined) set('explanation', patch.explanation?.trim() || null);
    if (fields.length === 0) {
      throw new HttpError(400, 'No fields to update');
    }
    values.push(questionId);
    const r = await query(
      `UPDATE questions SET ${fields.join(', ')} WHERE id = $${i} RETURNING *`,
      values
    );
    const row = r.rows[0] as { category_id: string };
    await this.syncCategoryQuestionCount(oldCategoryId);
    if (patch.categoryId && patch.categoryId !== oldCategoryId) {
      await this.syncCategoryQuestionCount(patch.categoryId);
    } else {
      await this.syncCategoryQuestionCount(row.category_id);
    }
    return r.rows[0];
  }

  async restoreQuestion(questionId: string) {
    const r = await query(
      `UPDATE questions SET is_active = true WHERE id = $1 RETURNING *`,
      [questionId]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Question not found');
    }
    const categoryId = (r.rows[0] as { category_id: string }).category_id;
    await this.syncCategoryQuestionCount(categoryId);
    return r.rows[0];
  }

  async deleteQuestion(questionId: string) {
    const r = await query(
      `UPDATE questions SET is_active = false WHERE id = $1 RETURNING id, category_id`,
      [questionId]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Question not found');
    }
    await this.syncCategoryQuestionCount((r.rows[0] as { category_id: string }).category_id);
    return { id: questionId, deleted: true };
  }

  /** Paginated friend async challenges (support / debug). */
  async listFriendChallenges(page = 1, limit = 20, search = '') {
    // Enforce pagination limits
    const safeLimit = Math.min(Math.max(1, limit), 100); // Max 100 challenges per page
    const safePage = Math.max(1, page);
    const offset = (safePage - 1) * safeLimit;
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
        [t, safeLimit, offset]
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
        page: safePage,
        limit: safeLimit,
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
      [safeLimit, offset]
    );
    const c = await query(`SELECT COUNT(*)::int AS n FROM friend_quiz_challenges`, []);
    return {
      items: r.rows.map((row) => mapRow(row as Record<string, unknown>)),
      total: (c.rows[0] as { n: number }).n,
      page: safePage,
      limit: safeLimit,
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

  async getSuspiciousLogs(page = 1, limit = 20) {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const safePage = Math.max(1, page);
    const offset = (safePage - 1) * safeLimit;

    const r = await query(
      `SELECT s.id, s.user_id, s.activity_type, s.details, s.created_at, u.name AS user_name, u.email AS user_email
       FROM suspicious_activity_logs s
       LEFT JOIN users u ON u.id = s.user_id
       ORDER BY s.created_at DESC
       LIMIT $1 OFFSET $2`,
      [safeLimit, offset]
    );

    const c = await query(`SELECT COUNT(*)::int AS n FROM suspicious_activity_logs`);

    return {
      items: r.rows,
      total: (c.rows[0] as { n: number }).n,
      page: safePage,
      limit: safeLimit,
    };
  }

  async autonomousSync() {
    // 1. Auto-moderation of reported questions
    const reportsRes = await query<{ question_id: string }>(
      `SELECT question_id
       FROM question_reports
       WHERE resolved = false
       GROUP BY question_id
       HAVING COUNT(*) >= 3`
    );
    
    const archivedQuestions: string[] = [];
    for (const row of reportsRes.rows) {
      const qid = row.question_id;
      // Mark question inactive
      const r = await query(
        `UPDATE questions SET is_active = false WHERE id = $1 RETURNING category_id`,
        [qid]
      );
      if (r.rows.length > 0) {
        archivedQuestions.push(qid);
        const catId = (r.rows[0] as { category_id: string }).category_id;
        await this.syncCategoryQuestionCount(catId);
      }
      // Resolve reports
      await query(
        `UPDATE question_reports SET resolved = true WHERE question_id = $1`,
        [qid]
      );
    }

    // 2. Auto-optimize remote config based on category trends
    const trendingRes = await query<{ category_id: string; name: string }>(
      `SELECT qs.category_id, c.name, COUNT(*)::int AS session_count
       FROM quiz_sessions qs
       JOIN categories c ON c.id = qs.category_id
       WHERE qs.completed_at >= NOW() - INTERVAL '7 days'
         AND qs.is_practice_review = false
       GROUP BY qs.category_id, c.name
       ORDER BY COUNT(*) DESC
       LIMIT 1`
    );

    let updatedBanner = false;
    let trendingCategoryName = '';
    if (trendingRes.rows.length > 0) {
      const topCat = trendingRes.rows[0];
      trendingCategoryName = topCat.name;
      
      const { remoteConfigService } = await import('../config/remote-config.service');
      const pmts = await remoteConfigService.getPaymentConfig();
      const hasPayments = pmts.razorpayEnabled && pmts.razorpayKeyId;
      if (!hasPayments) {
        await remoteConfigService.update({
          announcementEnabled: true,
          announcementTitle: `Trending: ${topCat.name}! 🔥`,
          announcementBody: `Join thousands of students playing ${topCat.name} quizzes today!`,
          announcementRoute: `/home/quiz-setup?categoryId=${topCat.category_id}`,
        });
        updatedBanner = true;
      }
    }

    return {
      success: true,
      archivedQuestions,
      trendingCategoryName,
      updatedBanner,
    };
  }
}

export const adminService = new AdminService();
