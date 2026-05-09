import type { Request, Response } from 'express';
import { getBattleOnlineCount } from './battle.socket';

/** Public: connected authenticated clients in `/battle` namespace (for “players online” pulse). */
export function getBattleStats(_req: Request, res: Response): void {
  res.json({
    onlineInBattle: getBattleOnlineCount(),
  });
}
