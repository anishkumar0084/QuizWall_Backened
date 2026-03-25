import { Response } from 'express';
import { query } from '../../config/database';
import { AuthenticatedRequest } from '../../types';
import { HttpError } from '../../utils/httpError';

export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const r = await query(
    `SELECT u.name, u.email, u.avatar, u.total_score, u.current_streak,
            COALESCE(lb.total_quizzes, 0)::int AS games_played
     FROM users u
     LEFT JOIN leaderboard lb ON lb.user_id = u.id
     WHERE u.id = $1`,
    [req.user!.userId]
  );
  if (r.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const row = r.rows[0] as {
    name: string;
    email: string;
    avatar: string | null;
    total_score: number;
    current_streak: number;
    games_played: number;
  };
  res.json({
    name: row.name,
    email: row.email,
    avatarUrl: row.avatar,
    totalScore: row.total_score,
    streak: row.current_streak,
    gamesPlayed: row.games_played,
  });
}
