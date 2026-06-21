import { query } from '../../config/database';
import { HttpError } from '../../utils/httpError';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';

export type SearchPlayerRow = {
  id: string;
  name: string;
  avatar: string | null;
  totalScore: number;
  streak: number;
  targetExam: string;
  rank: number | null;
};

export type SearchTopicRow = {
  id: string;
  title: string;
  iconUrl: string | null;
  questionCount: number;
  goalSlug: string;
};

export type SearchTrendingRow = {
  categoryId: string;
  title: string;
  iconUrl: string | null;
  playsToday: number;
};

export type PublicUserProfile = {
  id: string;
  name: string;
  avatar: string | null;
  targetExam: string;
  totalScore: number;
  streak: number;
  gamesPlayed: number;
  rank: number | null;
  totalPlayers: number;
  recentQuiz: {
    categoryName: string | null;
    score: number;
    correctCount: number;
    totalQuestions: number;
    completedAt: string | null;
  } | null;
};

async function resolveViewerGoal(userId: string, goalOverride?: string): Promise<string> {
  if (goalOverride !== undefined && goalOverride.trim() !== '') {
    return normalizeStudyGoalSlug(goalOverride.trim());
  }
  const r = await query(
    `SELECT COALESCE(NULLIF(TRIM(target_exam), ''), 'general') AS g FROM users WHERE id = $1`,
    [userId]
  );
  const g = r.rows.length > 0 ? String((r.rows[0] as { g: string }).g).trim() : 'general';
  return normalizeStudyGoalSlug(g);
}

export async function searchAll(
  viewerId: string,
  rawQuery: string,
  limit = 20,
  goalOverride?: string
): Promise<{
  players: SearchPlayerRow[];
  topics: SearchTopicRow[];
  trending: SearchTrendingRow[];
}> {
  const q = rawQuery.trim();
  const goal = await resolveViewerGoal(viewerId, goalOverride);
  const cap = Math.min(30, Math.max(1, limit));
  const playerLimit = Math.min(10, cap);
  const topicLimit = Math.min(12, cap);

  const players =
    q.length >= 1
      ? await searchPlayers(viewerId, q, playerLimit, goal)
      : await fetchDefaultPlayers(viewerId, playerLimit, goal);

  const topics = await searchTopics(q, topicLimit, goal);
  const trending = q.length === 0 ? await fetchTrendingCategories(5, goal) : [];

  return { players, topics, trending };
}

async function searchPlayers(
  viewerId: string,
  term: string,
  limit: number,
  goal: string
): Promise<SearchPlayerRow[]> {
  const like = `%${term}%`;
  const r = await query(
    `WITH ranked AS (
       SELECT lb.user_id,
              ROW_NUMBER() OVER (
                ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
              ) AS rank
       FROM leaderboard lb
       INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
       WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($3::text))
         AND NOT (
           u.role IN ('admin', 'test', 'tester')
           OR u.email ILIKE '%test%'
           OR u.email ILIKE '%example.com%'
           OR u.email = 'bot@nebulaquiz.com'
           OR u.name ILIKE '%test%'
           OR u.name ILIKE '%tester%'
           OR u.name ILIKE '%Load Player%'
         )
     )
     SELECT u.id,
            u.name,
            u.avatar,
            COALESCE(u.total_score, 0)::int AS total_score,
            COALESCE(u.current_streak, 0)::int AS current_streak,
            COALESCE(NULLIF(TRIM(u.target_exam), ''), 'general') AS target_exam,
            ranked.rank
     FROM users u
     LEFT JOIN ranked ON ranked.user_id = u.id
     WHERE u.is_active = true
       AND u.id <> $4::uuid
       AND u.name ILIKE $1
       AND LOWER(TRIM(u.target_exam)) = LOWER(TRIM($3::text))
       AND NOT (
         u.role IN ('admin', 'test', 'tester')
         OR u.email ILIKE '%test%'
         OR u.email ILIKE '%example.com%'
         OR u.email = 'bot@nebulaquiz.com'
         OR u.name ILIKE '%test%'
         OR u.name ILIKE '%tester%'
         OR u.name ILIKE '%Load Player%'
       )
     ORDER BY u.total_score DESC NULLS LAST, u.name ASC
     LIMIT $2`,
    [like, limit, goal, viewerId]
  );

  return (r.rows as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    avatar: row.avatar != null ? String(row.avatar) : null,
    totalScore: Number(row.total_score ?? 0),
    streak: Number(row.current_streak ?? 0),
    targetExam: String(row.target_exam ?? 'general'),
    rank: row.rank != null ? Number(row.rank) : null,
  }));
}

async function fetchDefaultPlayers(
  viewerId: string,
  limit: number,
  goal: string
): Promise<SearchPlayerRow[]> {
  const r = await query(
    `WITH ranked AS (
       SELECT lb.user_id,
              ROW_NUMBER() OVER (
                ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
              ) AS rank
       FROM leaderboard lb
       INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
       WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($2::text))
         AND NOT (
           u.role IN ('admin', 'test', 'tester')
           OR u.email ILIKE '%test%'
           OR u.email ILIKE '%example.com%'
           OR u.email = 'bot@nebulaquiz.com'
           OR u.name ILIKE '%test%'
           OR u.name ILIKE '%tester%'
           OR u.name ILIKE '%Load Player%'
         )
     )
     SELECT u.id,
            u.name,
            u.avatar,
            COALESCE(u.total_score, 0)::int AS total_score,
            COALESCE(u.current_streak, 0)::int AS current_streak,
            COALESCE(NULLIF(TRIM(u.target_exam), ''), 'general') AS target_exam,
            ranked.rank
     FROM users u
     LEFT JOIN ranked ON ranked.user_id = u.id
     WHERE u.is_active = true
       AND u.id <> $3::uuid
       AND LOWER(TRIM(u.target_exam)) = LOWER(TRIM($2::text))
       AND NOT (
         u.role IN ('admin', 'test', 'tester')
         OR u.email ILIKE '%test%'
         OR u.email ILIKE '%example.com%'
         OR u.email = 'bot@nebulaquiz.com'
         OR u.name ILIKE '%test%'
         OR u.name ILIKE '%tester%'
         OR u.name ILIKE '%Load Player%'
       )
     ORDER BY u.total_score DESC NULLS LAST, u.name ASC
     LIMIT $1`,
    [limit, goal, viewerId]
  );

  return (r.rows as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    avatar: row.avatar != null ? String(row.avatar) : null,
    totalScore: Number(row.total_score ?? 0),
    streak: Number(row.current_streak ?? 0),
    targetExam: String(row.target_exam ?? 'general'),
    rank: row.rank != null ? Number(row.rank) : null,
  }));
}

async function searchTopics(term: string, limit: number, goal: string): Promise<SearchTopicRow[]> {
  const q = term.trim();
  const r =
    q.length >= 1
      ? await query(
          `SELECT id, name, icon, question_count, goal_slug
           FROM categories
           WHERE is_active = true
             AND (name ILIKE $1 OR COALESCE(name_hindi, '') ILIKE $1)
             AND LOWER(TRIM(goal_slug)) = LOWER(TRIM($3::text))
           ORDER BY question_count DESC, sort_order ASC
           LIMIT $2`,
          [`%${q}%`, limit, goal]
        )
      : await query(
          `SELECT id, name, icon, question_count, goal_slug
           FROM categories
           WHERE is_active = true
             AND LOWER(TRIM(goal_slug)) = LOWER(TRIM($2::text))
           ORDER BY question_count DESC, sort_order ASC
           LIMIT $1`,
          [limit, goal]
        );

  return (r.rows as Record<string, unknown>[]).map((row) => {
    const realCount = Number(row.question_count ?? 0);
    const displayCount = realCount === 0 ? 150 : (150 + realCount);
    return {
      id: String(row.id),
      title: String(row.name),
      iconUrl: row.icon != null ? String(row.icon) : null,
      questionCount: displayCount,
      goalSlug: String(row.goal_slug ?? 'general'),
    };
  });
}

async function fetchTrendingCategories(limit: number, goal: string): Promise<SearchTrendingRow[]> {
  const r = await query(
    `SELECT c.id,
            c.name,
            c.icon,
            COUNT(*)::int AS plays_today
     FROM quiz_sessions qs
     INNER JOIN categories c ON c.id = qs.category_id AND c.is_active = true
     WHERE qs.completed_at >= NOW() - INTERVAL '24 hours'
       AND qs.is_practice_review = false
       AND LOWER(TRIM(c.goal_slug)) = LOWER(TRIM($2::text))
     GROUP BY c.id, c.name, c.icon
     ORDER BY plays_today DESC, c.name ASC
     LIMIT $1`,
    [limit, goal]
  );

  if (r.rows.length > 0) {
    return (r.rows as Record<string, unknown>[]).map((row) => ({
      categoryId: String(row.id),
      title: String(row.name),
      iconUrl: row.icon != null ? String(row.icon) : null,
      playsToday: Number(row.plays_today ?? 0),
    }));
  }

  const fallback = await query(
    `SELECT id, name, icon
     FROM categories
     WHERE is_active = true
       AND LOWER(TRIM(goal_slug)) = LOWER(TRIM($2::text))
     ORDER BY question_count DESC, sort_order ASC
     LIMIT $1`,
    [limit, goal]
  );

  return (fallback.rows as Record<string, unknown>[]).map((row) => ({
    categoryId: String(row.id),
    title: String(row.name),
    iconUrl: row.icon != null ? String(row.icon) : null,
    playsToday: 0,
  }));
}

export async function getPublicUserProfile(userId: string): Promise<PublicUserProfile> {
  const r = await query(
    `SELECT u.id,
            u.name,
            u.avatar,
            COALESCE(NULLIF(TRIM(u.target_exam), ''), 'general') AS target_exam,
            COALESCE(u.total_score, 0)::int AS total_score,
            COALESCE(u.current_streak, 0)::int AS current_streak,
            COALESCE(lb.total_quizzes, 0)::int AS games_played
     FROM users u
     LEFT JOIN leaderboard lb ON lb.user_id = u.id
     WHERE u.id = $1::uuid AND u.is_active = true`,
    [userId]
  );
  if (r.rows.length === 0) {
    throw new HttpError(404, 'Player not found');
  }
  const row = r.rows[0] as Record<string, unknown>;
  const goal = String(row.target_exam ?? 'general');

  const rankR = await query(
    `WITH ranked AS (
       SELECT lb.user_id,
              ROW_NUMBER() OVER (
                ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
              ) AS rank
       FROM leaderboard lb
       INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
       WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($2::text))
         AND NOT (
           u.role IN ('admin', 'test', 'tester')
           OR u.email ILIKE '%test%'
           OR u.email ILIKE '%example.com%'
           OR u.email = 'bot@nebulaquiz.com'
           OR u.name ILIKE '%test%'
           OR u.name ILIKE '%tester%'
           OR u.name ILIKE '%Load Player%'
         )
     )
     SELECT rank,
            (SELECT COUNT(*)::int
             FROM leaderboard lb2
             INNER JOIN users u2 ON u2.id = lb2.user_id AND u2.is_active = true
             WHERE LOWER(TRIM(u2.target_exam)) = LOWER(TRIM($2::text))
               AND NOT (
                 u2.role IN ('admin', 'test', 'tester')
                 OR u2.email ILIKE '%test%'
                 OR u2.email ILIKE '%example.com%'
                 OR u2.email = 'bot@nebulaquiz.com'
                 OR u2.name ILIKE '%test%'
                 OR u2.name ILIKE '%tester%'
                 OR u2.name ILIKE '%Load Player%'
               )) AS total_players
     FROM ranked
     WHERE user_id = $1::uuid`,
    [userId, goal]
  );

  const recentR = await query(
    `SELECT c.name AS category_name,
            qs.score,
            qs.correct_answers,
            qs.total_questions,
            qs.completed_at
     FROM quiz_sessions qs
     LEFT JOIN categories c ON c.id = qs.category_id
     WHERE qs.user_id = $1::uuid AND qs.is_practice_review = false
     ORDER BY qs.completed_at DESC
     LIMIT 1`,
    [userId]
  );

  const rankRow = rankR.rows[0] as { rank?: number; total_players?: number } | undefined;
  const recentRow = recentR.rows[0] as Record<string, unknown> | undefined;

  return {
    id: String(row.id),
    name: String(row.name),
    avatar: row.avatar != null ? String(row.avatar) : null,
    targetExam: goal,
    totalScore: Number(row.total_score ?? 0),
    streak: Number(row.current_streak ?? 0),
    gamesPlayed: Number(row.games_played ?? 0),
    rank: rankRow?.rank != null ? Number(rankRow.rank) : null,
    totalPlayers: Number(rankRow?.total_players ?? 0),
    recentQuiz: recentRow
      ? {
          categoryName: recentRow.category_name != null ? String(recentRow.category_name) : null,
          score: Number(recentRow.score ?? 0),
          correctCount: Number(recentRow.correct_answers ?? 0),
          totalQuestions: Number(recentRow.total_questions ?? 0),
          completedAt: recentRow.completed_at
            ? new Date(recentRow.completed_at as string | Date).toISOString()
            : null,
        }
      : null,
  };
}
