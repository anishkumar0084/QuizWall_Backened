/**
 * Creates a regular tester user in the database for Play Store reviewers.
 *
 * Usage:
 *   npm run create-tester [email] [password] [name]
 *
 * Example (Default):
 *   npm run create-tester
 *   (Creates tester@quizwala.com / TesterPassword@123)
 *
 * Example (Custom):
 *   npm run create-tester -- custom@test.com Password123 "Reviewer User"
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
  const email = process.argv[2] || 'tester@quizwala.com';
  const password = process.argv[3] || 'TesterPassword@123';
  const name = process.argv[4] || 'Play Store Tester';

  if (password.length < 6) {
    console.error('Password must be at least 6 characters.');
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
    console.log(`Email:    ${email}`);
    console.log(`Password: ${password}`);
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
    console.log(`Email:    ${email}`);
    console.log(`Password: ${password}`);
    console.log(`Name:     ${name}`);
  }

  console.log('\nYou can now provide these credentials to Google Play Store testers.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
