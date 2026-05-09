import { query } from '../config/database';
import { HttpError } from './httpError';

/** Validates slug exists in `study_goals`; returns normalized lowercase slug. */
export async function normalizeStudyGoalSlug(raw: string | undefined | null): Promise<string> {
  const slug = (raw ?? 'general').trim().toLowerCase() || 'general';
  const r = await query(`SELECT 1 FROM study_goals WHERE slug = $1`, [slug]);
  if (r.rows.length === 0) {
    throw new HttpError(400, 'Invalid study goal');
  }
  return slug;
}
