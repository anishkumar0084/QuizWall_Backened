import { config } from '../../config/env';
import { query } from '../../config/database';
import { HttpError } from '../../utils/httpError';
import { normalizeStudyGoalSlug } from '../../utils/studyGoal.util';
import { comparePassword, hashPassword } from '../../utils/hash.util';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../utils/jwt.util';
import { OAuth2Client } from 'google-auth-library';

const googleOAuthClient = new OAuth2Client(config.GOOGLE_OAUTH_CLIENT_ID);

function rowToUser(row: Record<string, unknown>) {
  const created = row.created_at as Date;
  const exam = row.target_exam != null ? String(row.target_exam) : 'general';
  return {
    id: row.id as string,
    name: row.name as string,
    email: row.email as string,
    avatar: (row.avatar as string | null) ?? null,
    role: (row.role as string | undefined) ?? 'user',
    isActive: row.is_active !== undefined ? Boolean(row.is_active) : true,
    totalScore: Number(row.total_score ?? 0),
    streak: Number(row.current_streak ?? 0),
    createdAt: created ? new Date(created).toISOString() : undefined,
    targetExam: exam || 'general',
  };
}

export class AuthService {
  async register(name: string, email: string, password: string, targetExam?: string) {
    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      throw new HttpError(409, 'Email already registered');
    }
    const goalSlug = await normalizeStudyGoalSlug(targetExam);
    const passwordHash = await hashPassword(password);
    const ins = await query(
      `INSERT INTO users (name, email, password_hash, target_exam)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, avatar, role, is_active, total_score, current_streak, created_at, target_exam`,
      [name, email, passwordHash, goalSlug]
    );
    const userRow = ins.rows[0] as Record<string, unknown>;
    const userId = userRow.id as string;

    await query(
      `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
       VALUES ($1, 0, 0, 0, NULL)`,
      [userId]
    );

    const accessToken = generateAccessToken(userId, email, 'user');
    const refreshToken = generateRefreshToken(userId);
    const exp = new Date();
    exp.setDate(exp.getDate() + 30);
    await query(`INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`, [
      userId,
      refreshToken,
      exp,
    ]);

    return {
      user: rowToUser(userRow),
      accessToken,
      refreshToken,
    };
  }

  async login(email: string, password: string) {
    const r = await query(
      `SELECT id, name, email, avatar, password_hash, role, is_active, total_score, current_streak, created_at,
              target_exam
       FROM users WHERE email = $1`,
      [email]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    const row = r.rows[0] as Record<string, unknown>;
    if (!row.is_active) {
      throw new HttpError(403, 'Account disabled');
    }
    const ok = await comparePassword(password, row.password_hash as string);
    if (!ok) {
      throw new HttpError(401, 'Invalid credentials');
    }
    const userId = row.id as string;
    const role = row.role as string;
    const accessToken = generateAccessToken(userId, email, role);
    const refreshToken = generateRefreshToken(userId);
    const exp = new Date();
    exp.setDate(exp.getDate() + 30);
    await query(`INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`, [
      userId,
      refreshToken,
      exp,
    ]);

    const { password_hash, ...rest } = row;
    void password_hash;
    return {
      user: rowToUser(rest as Record<string, unknown>),
      accessToken,
      refreshToken,
    };
  }

  async googleLogin(idToken: string, _deviceId?: string, targetExam?: string) {
    try {
      const ticket = await googleOAuthClient.verifyIdToken({
        idToken,
        audience: config.GOOGLE_OAUTH_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.email) {
        throw new HttpError(401, 'Invalid Google token payload');
      }

      const email = payload.email;
      const name = payload.name || 'Google User';
      const avatar = payload.picture || null;
      let goalSlug: string | undefined;
      if (targetExam !== undefined && String(targetExam).trim() !== '') {
        goalSlug = await normalizeStudyGoalSlug(targetExam);
      }

      const r = await query(
        `SELECT id, name, email, avatar, password_hash, role, is_active, total_score, current_streak, created_at,
                target_exam
         FROM users WHERE email = $1`,
        [email]
      );

      let userId = '';
      let role = 'user';
      let userRow;

      if (r.rows.length === 0) {
        const passwordHash = await hashPassword(Math.random().toString(36).slice(-10));
        const exam = goalSlug ?? 'neet';
        const ins = await query(
          `INSERT INTO users (name, email, password_hash, avatar, target_exam)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, name, email, avatar, role, is_active, total_score, current_streak, created_at,
                     target_exam`,
          [name, email, passwordHash, avatar, exam]
        );
        userRow = ins.rows[0] as Record<string, unknown>;
        userId = userRow.id as string;

        await query(
          `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
           VALUES ($1, 0, 0, 0, NULL)`,
          [userId]
        );
      } else {
        userRow = r.rows[0] as Record<string, unknown>;
        if (!userRow.is_active) {
          throw new HttpError(403, 'Account disabled');
        }
        userId = userRow.id as string;
        role = userRow.role as string;

        if (goalSlug) {
          await query(`UPDATE users SET target_exam = $1, updated_at = NOW() WHERE id = $2`, [
            goalSlug,
            userId,
          ]);
        }

        if (!userRow.avatar && avatar) {
          await query(`UPDATE users SET avatar = $1 WHERE id = $2`, [avatar, userId]);
          userRow.avatar = avatar;
        }
      }

      const accessToken = generateAccessToken(userId, email, role);
      const refreshToken = generateRefreshToken(userId);
      const exp = new Date();
      exp.setDate(exp.getDate() + 30);
      await query(`INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)`, [
        userId,
        refreshToken,
        exp,
      ]);

      const { password_hash, ...rest } = userRow;
      void password_hash;
      return {
        user: rowToUser(rest as Record<string, unknown>),
        accessToken,
        refreshToken,
      };
    } catch (e) {
      console.error(e);
      if (e instanceof HttpError) throw e;
      throw new HttpError(401, 'Invalid Google ID token');
    }
  }

  async refreshAccessToken(refreshToken: string) {
    const r = await query(`SELECT user_id, expires_at FROM refresh_tokens WHERE token = $1`, [
      refreshToken,
    ]);
    if (r.rows.length === 0) {
      throw new HttpError(401, 'Invalid refresh token');
    }
    const exp = new Date((r.rows[0] as { expires_at: Date }).expires_at);
    if (exp < new Date()) {
      throw new HttpError(401, 'Refresh token expired');
    }
    const { userId } = verifyRefreshToken(refreshToken);
    const u = await query(`SELECT email, role FROM users WHERE id = $1`, [userId]);
    if (u.rows.length === 0) {
      throw new HttpError(401, 'User not found');
    }
    const email = (u.rows[0] as { email: string }).email;
    const role = (u.rows[0] as { role: string }).role;
    const accessToken = generateAccessToken(userId, email, role);
    return { accessToken };
  }

  async logout(userId: string, refreshToken: string | undefined) {
    if (refreshToken) {
      await query(`DELETE FROM refresh_tokens WHERE token = $1 AND user_id = $2`, [
        refreshToken,
        userId,
      ]);
    }
  }

  async getProfile(userId: string) {
    const r = await query(
      `SELECT id, name, email, avatar, role, is_active, total_score, current_streak, created_at
       FROM users WHERE id = $1`,
      [userId]
    );
    if (r.rows.length === 0) {
      throw new HttpError(404, 'User not found');
    }
    return rowToUser(r.rows[0] as Record<string, unknown>);
  }
}

export const authService = new AuthService();
