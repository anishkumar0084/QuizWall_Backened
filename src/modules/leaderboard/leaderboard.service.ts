import { query } from '../../config/database';
import { deleteCache, deleteCacheByPattern, getCache, setCache } from '../../utils/cache.util';
const TTL = 300;

function goalLeaderboardKey(goalSlug: string): string {
  return `leaderboard:goal:${goalSlug}`;
}

export async function invalidateLeaderboardCaches(): Promise<void> {
  await deleteCacheByPattern('leaderboard:goal:*');
  await deleteCache('leaderboard:global');
}

export class LeaderboardService {
  async updateLeaderboard(userId: string, sessionScore: number): Promise<void> {
    const r = await query(`SELECT id FROM leaderboard WHERE user_id = $1`, [userId]);
    if (r.rows.length === 0) {
      await query(
        `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
         VALUES ($1, $2, 1, $2, NULL)`,
        [userId, sessionScore]
      );
    } else {
      await query(
        `UPDATE leaderboard SET
           total_quizzes = total_quizzes + 1,
           total_score = total_score + $2,
           avg_score = (avg_score * total_quizzes + $2) / (total_quizzes + 1),
           updated_at = NOW()
         WHERE user_id = $1`,
        [userId, sessionScore]
      );
    }

    await invalidateLeaderboardCaches();
  }

  /** Bonus points (e.g. quest rewards) without incrementing quiz counts. */
  async addBonusScore(userId: string, points: number): Promise<void> {
    if (!points || points < 1) {
      return;
    }
    const r = await query(
      `UPDATE leaderboard SET
         total_score = total_score + $2,
         updated_at = NOW()
       WHERE user_id = $1`,
      [userId, points]
    );
    if (Number(r.rowCount) < 1) {
      await query(
        `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score)
         VALUES ($1, $2, 0, 0)`,
        [userId, points]
      );
    }
    await invalidateLeaderboardCaches();
  }

  /**
   * Ranks players among those with the same `users.target_exam` (NEET vs JEE vs general, …).
   */
  async getGlobal(limit = 50, currentUserId?: string, goalSlug = 'general') {
    const cacheKey = goalLeaderboardKey(goalSlug);
    const cached = await getCache<unknown>(cacheKey);
    if (cached) {
      return this.formatRows(cached as Record<string, unknown>[], currentUserId);
    }

    const r = await query(
      `WITH ranked AS (
         SELECT lb.user_id,
                u.name,
                u.avatar,
                lb.total_score,
                lb.total_quizzes,
                ROW_NUMBER() OVER (
                  ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
                ) AS rank
         FROM leaderboard lb
         INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
         WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($2::text))
       )
       SELECT rank, user_id, name, avatar, total_score, total_quizzes
       FROM ranked
       ORDER BY rank ASC
       LIMIT $1`,
      [limit, goalSlug]
    );

    const rows = r.rows as Record<string, unknown>[];
    await setCache(cacheKey, rows, TTL);
    return this.formatRows(rows, currentUserId);
  }

  private formatRows(rows: Record<string, unknown>[], currentUserId?: string) {
    return rows.map((row, idx) => {
      const uid = row.user_id as string;
      return {
        rank: Number(row.rank) || idx + 1,
        name: String(row.name),
        score: Number(row.total_score),
        isCurrentUser: currentUserId ? uid === currentUserId : false,
      };
    });
  }

  /** When the user has no `leaderboard` row yet, `ranked` is false instead of HTTP 404. */
  async getMyRank(userId: string, goalSlug: string) {
    const totalPlayers = await query(
      `SELECT COUNT(*)::int AS c
       FROM leaderboard lb
       INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
       WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($1::text))`,
      [goalSlug]
    );
    const count = (totalPlayers.rows[0] as { c: number }).c;

    const me = await query(
      `WITH ranked AS (
         SELECT lb.user_id,
                u.name,
                u.avatar,
                lb.total_score,
                lb.total_quizzes,
                ROW_NUMBER() OVER (
                  ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
                ) AS rank
         FROM leaderboard lb
         INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
         WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($2::text))
       )
       SELECT rank, user_id, name, avatar, total_score, total_quizzes FROM ranked WHERE user_id = $1`,
      [userId, goalSlug]
    );

    if (me.rows.length === 0) {
      return {
        ranked: false as const,
        goal: goalSlug,
        totalPlayers: count,
      };
    }

    const myScore = (me.rows[0] as { total_score: number }).total_score;
    const nearby = await query(
      `WITH pool AS (
         SELECT lb.user_id,
                u.name,
                lb.total_score,
                ROW_NUMBER() OVER (
                  ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
                ) AS rank
         FROM leaderboard lb
         INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
         WHERE LOWER(TRIM(u.target_exam)) = LOWER(TRIM($2::text))
       )
       SELECT user_id, name, total_score, rank
       FROM pool
       ORDER BY ABS(total_score - $1::numeric) ASC, rank ASC
       LIMIT 5`,
      [myScore, goalSlug]
    );

    return {
      ranked: true as const,
      myEntry: this.formatRows(me.rows as Record<string, unknown>[], userId)[0],
      nearby: this.formatRows(nearby.rows as Record<string, unknown>[], userId),
      goal: goalSlug,
      totalPlayers: count,
    };
  }
}

export const leaderboardService = new LeaderboardService();
