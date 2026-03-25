import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { requireAdmin } from '../../middlewares/admin.middleware';
import * as ctrl from './categories.controller';

const r = Router();

r.get('/', ctrl.listAll);
r.get('/:id', ctrl.getOne);
r.post('/', authenticate, requireAdmin, ctrl.create);
r.put('/:id', authenticate, requireAdmin, ctrl.update);
r.patch('/:id/toggle', authenticate, requireAdmin, ctrl.toggle);

export default r;
