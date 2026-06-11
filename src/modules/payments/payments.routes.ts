import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validate } from '../../middlewares/validate.middleware';
import * as ctrl from './payments.controller';
import {
  createOrderValidator,
  testCompleteValidator,
  verifyPaymentValidator,
} from './payments.validator';

const r = Router();

r.get('/status', authenticate, ctrl.getStatus);
r.get('/orders/:orderId/status', authenticate, ctrl.getOrderStatus);
r.post('/orders', authenticate, createOrderValidator, validate, ctrl.createOrder);
r.post('/verify', authenticate, verifyPaymentValidator, validate, ctrl.verifyPayment);
r.post('/test-complete', authenticate, testCompleteValidator, validate, ctrl.testComplete);

export default r;
