import { Pool, QueryResultRow } from 'pg';
import { config } from './env';
import { logger } from './logger';

export const pool = new Pool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  database: config.DB_NAME,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  max: 10,
  idleTimeoutMillis: 30000,
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<{ rows: T[]; rowCount: number | null }> {
  return pool.query<T>(text, params);
}

export async function testDbConnection(): Promise<void> {
  await pool.query('SELECT 1');
  logger.info('PostgreSQL connected');
}
