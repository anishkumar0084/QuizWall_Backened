const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Pass credentials via CLI args or environment variables (never hardcode secrets):
//   node scripts/set-admin.js <email> <password> [name]
// Or set ADMIN_EMAIL, ADMIN_PASSWORD, and optionally ADMIN_NAME in your environment.
const ADMIN_EMAIL = process.argv[2] || process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.argv[3] || process.env.ADMIN_PASSWORD;
const ADMIN_NAME = process.argv[4] || process.env.ADMIN_NAME || 'Quiz Admin';

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Usage: node scripts/set-admin.js <email> <password> [name]');
  console.error('Or set ADMIN_EMAIL and ADMIN_PASSWORD environment variables.');
  process.exit(1);
}

if (ADMIN_PASSWORD.length < 8) {
  console.error('Admin password must be at least 8 characters long.');
  process.exit(1);
}

async function main() {
  let pool;
  if (process.env.DATABASE_URL) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });
  } else {
    pool = new Pool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      database: process.env.DB_NAME || 'nebulaquiz_db',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
    });
  }

  try {
    console.log(`Connecting to database...`);
    const client = await pool.connect();
    
    console.log(`Hashing password...`);
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);

    console.log(`Checking if user exists with email: ${ADMIN_EMAIL}`);
    const res = await client.query('SELECT id FROM users WHERE email = $1', [ADMIN_EMAIL]);

    let userId;
    if (res.rows.length > 0) {
      userId = res.rows[0].id;
      console.log(`User exists. Updating password, role to 'admin', and name to: ${ADMIN_NAME}...`);
      await client.query(
        `UPDATE users SET password_hash = $1, role = 'admin', name = $2, updated_at = NOW() WHERE id = $3`,
        [hash, ADMIN_NAME, userId]
      );
      console.log(`Successfully updated user to Admin.`);
    } else {
      console.log(`User does not exist. Creating new admin user...`);
      const ins = await client.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'admin')
         RETURNING id`,
        [ADMIN_NAME, ADMIN_EMAIL, hash]
      );
      userId = ins.rows[0].id;
      console.log(`Successfully created new Admin user.`);
    }

    // Ensure leaderboard row exists
    await client.query(
      `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
       VALUES ($1, 0, 0, 0, NULL)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId]
    );
    console.log(`Leaderboard row verified.`);
    
    client.release();
    console.log(`\n======================================================`);
    console.log(`SUCCESS!`);
    console.log(`Admin Email: ${ADMIN_EMAIL}`);
    console.log(`Admin Role:  admin`);
    console.log(`======================================================`);
  } catch (err) {
    console.error(`Error executing script:`, err);
  } finally {
    await pool.end();
  }
}

main();
