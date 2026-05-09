import { Request, Response } from 'express';
import { remoteConfigService } from './remote-config.service';

/** No auth — mobile app bootstraps AdMob unit IDs & ads on/off. */
export async function getMobileConfig(_req: Request, res: Response): Promise<void> {
  const row = await remoteConfigService.getRow();
  const payload = remoteConfigService.toPublicMobile(row);
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.json(payload);
}
