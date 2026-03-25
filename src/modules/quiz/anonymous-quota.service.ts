import { query } from '../../config/database';

export class AnonymousQuotaService {
  async getCompletedCount(deviceId: string): Promise<number> {
    const r = await query(
      `SELECT completed_quizzes FROM anonymous_quiz_usage WHERE device_id = $1`,
      [deviceId]
    );
    if (r.rows.length === 0) return 0;
    return Number((r.rows[0] as { completed_quizzes: number }).completed_quizzes);
  }

  /** Increments completed quiz count for this device; returns new total. */
  async recordCompletion(deviceId: string): Promise<number> {
    const r = await query(
      `INSERT INTO anonymous_quiz_usage (device_id, completed_quizzes)
       VALUES ($1, 1)
       ON CONFLICT (device_id) DO UPDATE SET
         completed_quizzes = anonymous_quiz_usage.completed_quizzes + 1,
         updated_at = NOW()
       RETURNING completed_quizzes`,
      [deviceId]
    );
    return Number((r.rows[0] as { completed_quizzes: number }).completed_quizzes);
  }
}

export const anonymousQuotaService = new AnonymousQuotaService();
