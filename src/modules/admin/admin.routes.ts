import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { requireAdmin } from '../../middlewares/admin.middleware';
import * as ctrl from './admin.controller';

const r = Router();

r.use(authenticate, requireAdmin);

r.get('/dashboard', ctrl.getDashboard);
r.get('/categories', ctrl.listCategories);
r.get('/users', ctrl.getUsers);
r.patch('/users/:id/toggle', ctrl.toggleUser);
r.post('/questions/generate', ctrl.generateQuestions);
r.get('/questions', ctrl.listQuestions);
r.delete('/questions/:id', ctrl.removeQuestion);

export default r;
