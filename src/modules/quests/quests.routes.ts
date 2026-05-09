import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as ctrl from './quests.controller';
import { claimQuestValidator } from './quests.validator';

const r = Router();

r.get('/', authenticate, ctrl.listQuests);
r.post('/:questId/claim', authenticate, claimQuestValidator, validate, ctrl.claimQuest);

export default r;
