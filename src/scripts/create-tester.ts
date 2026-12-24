/**
 * Creates a regular tester user in the database for Play Store reviewers.
 *
 * Usage:
 *   npm run create-tester -- <email> <password> [name]
 *
 * Example:
 *   npm run create-tester -- tester@yourdomain.com 'StrongPassword123!' "Reviewer User"
 *
 * Or set TESTER_EMAIL, TESTER_PASSWORD, and optionally TESTER_NAME in your environment.
 */
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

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
  const email = process.argv[2] || process.env.TESTER_EMAIL;
  const password = process.argv[3] || process.env.TESTER_PASSWORD;
  const name = process.argv[4] || process.env.TESTER_NAME || 'Play Store Tester';

  if (!email || !password) {
    console.error('Usage: npm run create-tester -- <email> <password> [name]');
    console.error('Or set TESTER_EMAIL and TESTER_PASSWORD environment variables.');
    process.exitCode = 1;
    return;
  }

  if (password.length < 8) {
    console.error('Password must be at least 8 characters.');
    process.exitCode = 1;
    return;
  }

  const hash = await hashPassword(password);
  const existing = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);

  if (existing.rows.length > 0) {
    const userId = existing.rows[0].id;
    await query(
      `UPDATE users SET password_hash = $1, role = 'user', name = $2, is_active = true, updated_at = NOW() WHERE email = $3`,
      [hash, name, email]
    );
    await ensureLeaderboardRow(userId);
    console.log(`\nUpdated existing tester user:`);
    console.log(`Email: ${email}`);
  } else {
    const ins = await query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role, target_exam)
       VALUES ($1, $2, $3, 'user', 'neet')
       RETURNING id`,
      [name, email, hash]
    );
    const userId = ins.rows[0].id;
    await ensureLeaderboardRow(userId);
    console.log(`\nCreated new tester user:`);
    console.log(`Email: ${email}`);
    console.log(`Name:  ${name}`);
  }

  console.log('\nYou can now provide these credentials to Google Play Store testers.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
