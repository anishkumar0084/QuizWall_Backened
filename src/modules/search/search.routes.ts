import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import * as ctrl from './search.controller';

const r = Router();

r.get('/', authenticate, ctrl.search);
r.get('/players/:userId', authenticate, ctrl.getPublicProfile);

export default r;
