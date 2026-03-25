import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import * as ctrl from './leaderboard.controller';

const r = Router();

r.get('/', authenticate, ctrl.getGlobal);
r.get('/my-rank', authenticate, ctrl.getMyRank);

export default r;
