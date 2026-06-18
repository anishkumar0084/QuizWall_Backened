/**
 * Load test simulating concurrent Socket.IO battle players.
 * Registers players via HTTP and connects them via Socket.IO to /battle namespace.
 *
 * Usage:
 *   node scripts/load-test-socket.mjs
 *   LOAD_TEST_URL=http://localhost:3002 CONCURRENCY=20 DURATION_SEC=15 node scripts/load-test-socket.mjs
 */

import { io as clientIo } from 'socket.io-client';
import pg from 'pg';
const { Client } = pg;

const BASE_URL = (process.env.LOAD_TEST_URL || 'http://localhost:3002').replace(/\/$/, '');
const CONCURRENCY = Math.max(2, parseInt(process.env.CONCURRENCY || '10', 10));
const DURATION_SEC = Math.max(5, parseInt(process.env.DURATION_SEC || '10', 10));
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:Anishkumar2025@localhost:5434/quizwala_db?schema=public';

const results = {
  registered: 0,
  connected: 0,
  matched: 0,
  errors: 0,
  disconnects: 0,
  matchLatencies: [],
  roundAnswers: 0,
};

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

async function seedTestData() {
  const client = new Client({ connectionString: DATABASE_URL });
  try {
    await client.connect();
    
    // 1. Get NEET category ID
    const catRes = await client.query("SELECT id FROM categories WHERE goal_slug = 'neet' LIMIT 1");
    if (catRes.rows.length === 0) {
      console.warn('NEET category not found in DB. Seeding temporary category...');
      const catInsert = await client.query(
        "INSERT INTO categories (name, goal_slug, is_active) VALUES ('NEET Biology', 'neet', true) RETURNING id"
      );
      catRes.rows.push(catInsert.rows[0]);
    }
    const categoryId = catRes.rows[0].id;
    
    // 2. Insert 5 medium questions
    for (let i = 1; i <= 5; i++) {
      await client.query(`
        INSERT INTO questions (category_id, question, option_a, option_b, option_c, option_d, correct_option, difficulty, language, source)
        VALUES ($1, $2, 'A', 'B', 'C', 'D', 'A', 'medium', 'en', 'manual')
      `, [categoryId, `Load test question ${i}`]);
    }
    console.log('Seeded 5 medium NEET questions successfully.');
    return categoryId;
  } catch (err) {
    console.error('Failed to seed test data:', err.message);
    return null;
  } finally {
    await client.end();
  }
}

async function cleanupTestData() {
  const client = new Client({ connectionString: DATABASE_URL });
  try {
    await client.connect();
    await client.query("DELETE FROM questions WHERE question LIKE 'Load test question%'");
    console.log('Cleaned up seeded test questions.');
  } catch (err) {
    console.error('Failed to clean up test data:', err.message);
  } finally {
    await client.end();
  }
}

async function registerUser(idx, categoryId) {
  const email = `sock-load-${idx}-${Date.now()}@example.com`;
  const password = 'password123';
  const url = `${BASE_URL}/v1/auth/register`;
  
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Load Player ${idx}`,
        email,
        password,
        targetExam: 'neet',
      }),
    });
    if (!res.ok) {
      throw new Error(`Register failed with status ${res.status}`);
    }
    const data = await res.json();
    results.registered += 1;
    return data.accessToken;
  } catch (err) {
    results.errors += 1;
    console.error(`[Player ${idx}] Registration error:`, err.message);
    return null;
  }
}

async function simulatePlayer(idx, deadline, categoryId) {
  const token = await registerUser(idx, categoryId);
  if (!token) return;

  const socket = clientIo(`${BASE_URL}/battle`, {
    path: '/socket.io/',
    transports: ['websocket'],
    auth: { token: `Bearer ${token}` },
    forceNew: true,
  });

  let matchStartTime = null;

  socket.on('connect', () => {
    results.connected += 1;
    matchStartTime = performance.now();
    socket.emit('battle:find_match', { categoryId, mode: 'quick' });
  });

  socket.on('battle:matched', (data) => {
    results.matched += 1;
    if (matchStartTime) {
      results.matchLatencies.push(performance.now() - matchStartTime);
    }
  });

  socket.on('battle:question', (data) => {
    const delay = 300 + Math.random() * 500;
    setTimeout(() => {
      if (socket.connected) {
        socket.emit('battle:answer', {
          roomId: data.roomId,
          questionId: data.question.id,
          selectedIndex: Math.floor(Math.random() * 4),
        });
        results.roundAnswers += 1;
      }
    }, delay);
  });

  socket.on('battle:error', (err) => {
    results.errors += 1;
    console.error(`[Player ${idx}] Battle error:`, err);
  });

  socket.on('disconnect', () => {
    results.disconnects += 1;
  });

  const timeToWait = deadline - Date.now();
  if (timeToWait > 0) {
    await new Promise((resolve) => setTimeout(resolve, timeToWait));
  }

  socket.disconnect();
}

async function main() {
  console.log('--- Initializing Socket.IO Battle Load Test ---');
  const categoryId = await seedTestData();
  if (!categoryId) {
    process.exit(1);
  }

  console.log(`\nSocket.IO Battle Load Test → ${BASE_URL}`);
  console.log(`Concurrency: ${CONCURRENCY} players, Duration: ${DURATION_SEC}s`);

  const deadline = Date.now() + DURATION_SEC * 1000;
  
  const playerPromises = [];
  for (let i = 0; i < CONCURRENCY; i++) {
    playerPromises.push(simulatePlayer(i, deadline, categoryId));
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  await Promise.all(playerPromises);

  const sortedLatencies = [...results.matchLatencies].sort((a, b) => a - b);
  
  console.log('\n--- Socket Load Test Results ---');
  console.log(`Registered:      ${results.registered}`);
  console.log(`Connected:       ${results.connected}`);
  console.log(`Matched Players: ${results.matched}`);
  console.log(`Errors:          ${results.errors}`);
  console.log(`Disconnects:     ${results.disconnects}`);
  console.log(`Round Answers:   ${results.roundAnswers}`);
  console.log(`Match Latency p50: ${percentile(sortedLatencies, 50).toFixed(1)} ms`);
  console.log(`Match Latency p95: ${percentile(sortedLatencies, 95).toFixed(1)} ms`);
  console.log(`Match Latency p99: ${percentile(sortedLatencies, 99).toFixed(1)} ms`);

  const successRate = CONCURRENCY > 0 ? (results.matched / CONCURRENCY) * 100 : 0;
  console.log(`Match Success Rate: ${successRate.toFixed(2)}%`);
  
  // Cleanup
  await cleanupTestData();

  if (results.errors > CONCURRENCY * 0.1) {
    console.error('\nSocket load test failed due to high error rate.');
    process.exit(1);
  }
  
  console.log('\nSocket load test completed successfully.');
}

main().catch(async (err) => {
  console.error(err);
  await cleanupTestData();
  process.exit(1);
});
