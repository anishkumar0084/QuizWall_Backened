import { Router } from 'express';
import { getBattleStats, challengeFriend } from './battle.controller';
import { authenticate } from '../../middlewares/auth.middleware';

const router = Router();

router.get('/stats', getBattleStats);
router.post('/challenge', authenticate, challengeFriend);

export default router;
