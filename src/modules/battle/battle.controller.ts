import type { Request, Response } from 'express';
import { getBattleOnlineCount } from './battle.socket';
import { sendNotificationToUser } from '../notifications/fcm-admin.service';
import { query } from '../../config/database';
import { logger } from '../../config/logger';
import { AuthenticatedRequest } from '../../types';

/** Public: connected authenticated clients in `/battle` namespace (for “players online” pulse). */
export function getBattleStats(_req: Request, res: Response): void {
  res.json({
    onlineInBattle: getBattleOnlineCount(),
  });
}

/** POST /v1/battle/challenge — Send real-time battle challenge FCM notification to a friend. */
export async function challengeFriend(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { opponentId, categoryId, inviteCode } = req.body as {
    opponentId?: string;
    categoryId?: string;
    inviteCode?: string;
  };
  const challengerId = req.user?.userId;

  if (!opponentId || !categoryId || !inviteCode) {
    res.status(400).json({ success: false, message: 'opponentId, categoryId, and inviteCode are required' });
    return;
  }

  if (!challengerId) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  try {
    // 1. Fetch challenger name
    const challengerRes = await query('SELECT name FROM users WHERE id = $1', [challengerId]);
    if (challengerRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Challenger user not found' });
      return;
    }
    const challengerName = String((challengerRes.rows[0] as { name: string }).name);

    // 2. Fetch category name
    const categoryRes = await query('SELECT name FROM categories WHERE id = $1', [categoryId]);
    if (categoryRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Category not found' });
      return;
    }
    const categoryName = String((categoryRes.rows[0] as { name: string }).name);

    // 3. Send Notification to opponent
    const routePath = `/home/battle?challengeCode=${inviteCode}&challengerName=${encodeURIComponent(challengerName)}&categoryName=${encodeURIComponent(categoryName)}`;
    await sendNotificationToUser(
      opponentId,
      'Battle Challenge! ⚔️',
      `${challengerName} has challenged you to a live quiz battle in ${categoryName}!`,
      {
        action: 'live_battle',
        challengeCode: String(inviteCode),
        challengerName,
        categoryName,
        route: routePath,
      }
    );

    res.json({ success: true });
  } catch (error) {
    logger.warn('Failed to send battle challenge notification', {
      error: error instanceof Error ? error.message : String(error),
    });
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
