/**
 * Test database helper utilities.
 * Provides functions for setting up and tearing down test data.
 */

import { pool } from '../../src/config/database';
import { hashPassword } from '../../src/utils/hash.util';

/**
 * Clean all tables for a fresh test environment
 */
export async function cleanDatabase(): Promise<void> {
  await pool.query('TRUNCATE users, categories, questions, quiz_sessions, leaderboard, refresh_tokens, user_shop_inventory CASCADE');
}

/**
 * Create a test user
 */
export async function createTestUser(overrides?: {
  name?: string;
  email?: string;
  password?: string;
  targetExam?: string;
  role?: string;
  totalScore?: number;
  gems?: number;
}): Promise<{ id: string; email: string; name: string }> {
  const defaults = {
    name: 'Test User',
    email: `test-${Date.now()}@example.com`,
    password: 'password123',
    targetExam: 'general',
    role: 'user',
    totalScore: 0,
    gems: 0,
  };

  const data = { ...defaults, ...overrides };
  const passwordHash = await hashPassword(data.password);

  const result = await pool.query(
    `INSERT INTO users (name, email, password_hash, target_exam, role, total_score, gems)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, email, name`,
    [data.name, data.email, passwordHash, data.targetExam, data.role, data.totalScore, data.gems]
  );

  const user = result.rows[0] as { id: string; email: string; name: string };

  // Create leaderboard entry
  await pool.query(
    `INSERT INTO leaderboard (user_id, total_score, total_quizzes, avg_score, rank)
     VALUES ($1, $2, 0, 0, NULL)`,
    [user.id, data.totalScore]
  );

  return user;
}

/**
 * Create a test category
 */
export async function createTestCategory(overrides?: {
  name?: string;
  goalSlug?: string;
  isActive?: boolean;
}): Promise<{ id: string; name: string }> {
  const defaults = {
    name: `Test Category ${Date.now()}`,
    goalSlug: 'general',
    isActive: true,
  };

  const data = { ...defaults, ...overrides };

  const result = await pool.query(
    `INSERT INTO categories (name, goal_slug, is_active)
     VALUES ($1, $2, $3)
     RETURNING id, name`,
    [data.name, data.goalSlug, data.isActive]
  );

  return result.rows[0] as { id: string; name: string };
}

/**
 * Create a test question
 */
export async function createTestQuestion(
  categoryId: string,
  overrides?: {
    question?: string;
    difficulty?: string;
    correctOption?: string;
  }
): Promise<{ id: string; question: string }> {
  const defaults = {
    question: `Test question ${Date.now()}`,
    optionA: 'Option A',
    optionB: 'Option B',
    optionC: 'Option C',
    optionD: 'Option D',
    correctOption: 'A',
    difficulty: 'medium',
  };

  const data = { ...defaults, ...overrides };

  const result = await pool.query(
    `INSERT INTO questions (category_id, question, option_a, option_b, option_c, option_d, correct_option, difficulty, language, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'en', 'manual')
     RETURNING id, question`,
    [categoryId, data.question, data.optionA, data.optionB, data.optionC, data.optionD, data.correctOption, data.difficulty]
  );

  return result.rows[0] as { id: string; question: string };
}

/**
 * Setup database for integration tests
 */
export async function setupTestDb(): Promise<void> {
  // Ensure UUID extension exists
  await pool.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
  
  // Clean database
  await cleanDatabase();
}

/**
 * Teardown database after tests
 */
export async function teardownTestDb(): Promise<void> {
  await pool.end();
}
