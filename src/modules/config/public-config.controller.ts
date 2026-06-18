import { Request, Response } from 'express';
import { remoteConfigService } from './remote-config.service';
import { query } from '../../config/database';

/** No auth — mobile app bootstraps AdMob unit IDs & ads on/off. */
export async function getMobileConfig(_req: Request, res: Response): Promise<void> {
  const row = await remoteConfigService.getRow();
  const payload = remoteConfigService.toPublicMobile(row);
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.json(payload);
}

/** Fetch all active study goals. */
export async function getStudyGoals(_req: Request, res: Response): Promise<void> {
  const r = await query(`
    SELECT slug, name, name_hindi as "nameHindi", description, sort_order as "sortOrder"
    FROM study_goals
    WHERE is_active = TRUE
    ORDER BY sort_order ASC, slug ASC
  `);
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.json({ success: true, data: r.rows });
}
