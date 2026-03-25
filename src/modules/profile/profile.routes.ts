import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import * as ctrl from './profile.controller';

const r = Router();

r.get('/me', authenticate, ctrl.getProfile);

export default r;
