import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { authLimiter } from '../../middlewares/rateLimit.middleware';
import { loginValidator, registerValidator, googleAuthValidator } from './auth.validator';
import * as ctrl from './auth.controller';

const r = Router();

r.post('/register', authLimiter, registerValidator, validate, ctrl.register);
r.post('/login', authLimiter, loginValidator, validate, ctrl.login);
r.post('/google', authLimiter, googleAuthValidator, validate, ctrl.googleAuth);
r.post('/refresh-token', ctrl.refreshToken);
r.post('/logout', authenticate, ctrl.logout);
r.get('/me', authenticate, ctrl.getProfile);

export default r;
