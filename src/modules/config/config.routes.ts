import { Router } from 'express';
import * as ctrl from './public-config.controller';

const r = Router();

r.get('/mobile', ctrl.getMobileConfig);

export default r;
