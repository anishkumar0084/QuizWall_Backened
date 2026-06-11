import { Pool, QueryResultRow } from 'pg';
import { config } from './env';
import { logger } from './logger';

export const pool = new Pool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  database: config.DB_NAME,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  max: config.NODE_ENV === 'production' ? 50 : 10,
  min: config.NODE_ENV === 'production' ? 5 : 2,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  logger.error('Unexpected database pool error', err);
});

pool.on('connect', () => {
  logger.debug('New database client connected');
});

pool.on('remove', () => {
  logger.debug('Database client removed from pool');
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

export function getPoolStats(): { total: number; idle: number; waiting: number } {
  return {
    total: pool.totalCount,
    idle: pool.idleCount,
    waiting: pool.waitingCount,
  };
}
