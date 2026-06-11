import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import * as ctrl from './monetization.controller';

const r = Router();

r.post('/track', authenticate, ctrl.trackAction);
r.get('/nudge', authenticate, ctrl.getNudge);

export default r;
