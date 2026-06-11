import { pool } from '../../src/config/database';
import { disconnectRedis } from '../../src/config/redis';

export default async function globalTeardown(): Promise<void> {
  try {
    await pool.end();
  } catch {
    // pool may already be closed
  }
  try {
    await disconnectRedis();
  } catch {
    // redis may not be connected
  }
}
