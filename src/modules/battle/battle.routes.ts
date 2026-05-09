import { Router } from 'express';
import { getBattleStats } from './battle.controller';

const router = Router();

router.get('/stats', getBattleStats);

export default router;
