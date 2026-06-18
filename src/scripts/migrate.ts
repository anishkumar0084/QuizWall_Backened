/**
 * SQL migrations tracker — Docker initdb only runs on an empty Postgres volume.
 * Use this to apply new .sql files on existing databases, or to baseline a DB
 * that was created before schema_migrations existed.
 *
 * From nebulaquiz-backend (with .env):
 *   npm run migrate              — apply pending migrations
 *   npm run migrate:baseline     — mark all files in database/migrations as applied (no SQL run)
 *
 * Baseline: run once on a DB that already has tables from Docker init (so migrate does not re-run 001…).
 */
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

import { pool } from '../config/database';
import { logger } from '../config/logger';

async function ensureMigrationsTableOnly(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function migrationsDir(): string {
  return path.join(process.cwd(), 'database', 'migrations');
}

function listMigrationFiles(): string[] {
  const dir = migrationsDir();
  if (!fs.existsSync(dir)) {
    throw new Error(`Migrations directory not found: ${dir}`);
  }
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function splitSqlStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function getApplied(): Promise<Set<string>> {
  const r = await pool.query<{ filename: string }>(`SELECT filename FROM schema_migrations`);
  return new Set(r.rows.map((x) => x.filename));
}

async function applyFile(filename: string, rawSql: string): Promise<void> {
  const statements = splitSqlStatements(rawSql);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const stmt of statements) {
      await client.query(stmt);
    }
    await client.query(`INSERT INTO schema_migrations (filename) VALUES ($1)`, [filename]);
    await client.query('COMMIT');
    logger.info(`Migration applied: ${filename}`);
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    client.release();
  }
}

async function baseline(): Promise<void> {
  const files = listMigrationFiles();
  for (const f of files) {
    await pool.query(
      `INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING`,
      [f]
    );
  }
   
  console.log(`Baseline complete: ${files.length} migration file(s) recorded.`);
}

async function migrate(): Promise<void> {
  const files = listMigrationFiles();
  const applied = await getApplied();
  let ran = 0;
  for (const f of files) {
    if (applied.has(f)) {
      continue;
    }
    const full = path.join(migrationsDir(), f);
    const raw = fs.readFileSync(full, 'utf8');
    await applyFile(f, raw);
    ran += 1;
  }
  if (ran === 0) {
     
    console.log('No pending migrations.');
  } else {
     
    console.log(`Applied ${ran} migration(s).`);
  }
}

async function main(): Promise<void> {
  const baselineMode = process.argv.includes('--baseline');
  await ensureMigrationsTableOnly();

  if (baselineMode) {
    await baseline();
    return;
  }
  await migrate();
}

main()
  .catch((err: Error) => {
    logger.error(`migrate failed: ${err.message}`);
     
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
