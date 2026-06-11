import { body } from 'express-validator';

export const createOrderValidator = [
  body('productType').isIn(['gem_pack', 'subscription']),
  body('productId').trim().isLength({ min: 1, max: 64 }),
];

export const verifyPaymentValidator = [
  body('orderId').isUUID(),
  body('razorpayPaymentId').trim().isLength({ min: 1, max: 100 }),
  body('razorpaySignature').trim().isLength({ min: 1, max: 255 }),
];

export const testCompleteValidator = [body('orderId').isUUID()];
