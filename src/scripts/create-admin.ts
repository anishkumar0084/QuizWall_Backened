/**
 * Admin panel ke liye user banata / purane user ko admin + naya password deta hai.
 *
 * nebulaquiz-backend folder se chalao (wahan .env hona chahiye):
 *   npm run create-admin -- <email> <password> [name]
 *
 * Example:
 *   npm run create-admin -- admin@yourdomain.com 'StrongPassword123!' "Quiz Admin"
 */
import * as dotenv from 'dotenv';

dotenv.config();

import { pool, query } from '../config/database';
import { hashPassword } from '../utils/hash.util';

async function ensureLeaderboardRow(userId: string): Promise<void> {
  await query(
    `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
     VALUES ($1, 0, 0, 0, NULL)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
}

async function main(): Promise<void> {
  const [, , email, password, nameArg] = process.argv;
  const name = nameArg ?? 'Admin';

  if (!email || !password) {
    console.error('Usage: npm run create-admin -- <email> <password> [name]');
    console.error('Example: npm run create-admin -- admin@yourdomain.com "StrongPassword123!"');
    process.exitCode = 1;
    return;
  }

  if (password.length < 6) {
    console.error('Password kam se kam 6 characters ka hona chahiye.');
    process.exitCode = 1;
    return;
  }

  const hash = await hashPassword(password);

  const existing = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);

  if (existing.rows.length > 0) {
    const userId = existing.rows[0].id;
    await query(
      `UPDATE users SET password_hash = $1, role = 'admin', name = $2, updated_at = NOW() WHERE email = $3`,
      [hash, name, email]
    );
    await ensureLeaderboardRow(userId);
    console.log(`Ho gaya: pehle se maujood user ko admin banaya aur password update kiya — ${email}`);
  } else {
    const ins = await query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       RETURNING id`,
      [name, email, hash]
    );
    const userId = ins.rows[0].id;
    await ensureLeaderboardRow(userId);
    console.log(`Ho gaya: naya admin user banaya — ${email}`);
  }

  console.log('Ab admin panel par isi email aur password se login karo.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
