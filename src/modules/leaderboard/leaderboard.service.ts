import { query } from '../../config/database';
import { deleteCache, getCache, setCache } from '../../utils/cache.util';
import { HttpError } from '../../utils/httpError';

const GLOBAL_KEY = 'leaderboard:global';
const TTL = 300;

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

    await query(`
      UPDATE leaderboard lb SET rank = r.rnk
      FROM (
        SELECT user_id, ROW_NUMBER() OVER (ORDER BY total_score DESC, updated_at ASC) AS rnk
        FROM leaderboard
      ) r
      WHERE lb.user_id = r.user_id
    `);

    await deleteCache(GLOBAL_KEY);
  }

  async getGlobal(limit = 50, currentUserId?: string) {
    const cached = await getCache<unknown>(GLOBAL_KEY);
    if (cached) {
      return this.formatRows(cached as Record<string, unknown>[], currentUserId);
    }

    const r = await query(
      `SELECT lb.rank, lb.user_id, u.name, u.avatar, lb.total_score, lb.total_quizzes
       FROM leaderboard lb
       JOIN users u ON u.id = lb.user_id
       WHERE u.is_active = true
       ORDER BY lb.total_score DESC NULLS LAST, lb.updated_at ASC
       LIMIT $1`,
      [limit]
    );

    const rows = r.rows as Record<string, unknown>[];
    await setCache(GLOBAL_KEY, rows, TTL);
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

  async getMyRank(userId: string) {
    const me = await query(
      `SELECT lb.rank, lb.user_id, u.name, u.avatar, lb.total_score, lb.total_quizzes
       FROM leaderboard lb
       JOIN users u ON u.id = lb.user_id
       WHERE lb.user_id = $1`,
      [userId]
    );
    if (me.rows.length === 0) {
      throw new HttpError(404, 'Not on leaderboard yet');
    }
    const totalPlayers = await query(`SELECT COUNT(*)::int AS c FROM leaderboard`);
    const count = (totalPlayers.rows[0] as { c: number }).c;

    const myScore = (me.rows[0] as { total_score: number }).total_score;
    const nearby = await query(
      `SELECT lb.rank, lb.user_id, u.name, lb.total_score
       FROM leaderboard lb
       JOIN users u ON u.id = lb.user_id
       ORDER BY ABS(lb.total_score - $1) ASC, lb.rank ASC
       LIMIT 5`,
      [myScore]
    );

    return {
      myEntry: this.formatRows(me.rows as Record<string, unknown>[], userId)[0],
      nearby: this.formatRows(nearby.rows as Record<string, unknown>[], userId),
      totalPlayers: count,
    };
  }
}

export const leaderboardService = new LeaderboardService();
