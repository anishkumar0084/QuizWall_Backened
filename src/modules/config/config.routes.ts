import { Router } from 'express';
import * as ctrl from './public-config.controller';

const r = Router();

r.get('/mobile', ctrl.getMobileConfig);
r.get('/study-goals', ctrl.getStudyGoals);

export default r;
