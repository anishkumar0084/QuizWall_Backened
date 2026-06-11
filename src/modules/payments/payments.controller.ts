import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../types';
import { success } from '../../utils/response.util';
import * as paymentsService from './payments.service';
import type { PaymentProductType } from './payment.types';

export async function getStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const data = await paymentsService.getPaymentStatus(req.user!.userId);
  success(res, data);
}

export async function createOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { productType, productId } = req.body as {
    productType: PaymentProductType;
    productId: string;
  };
  const data = await paymentsService.createPaymentOrder(req.user!.userId, productType, productId);
  success(res, data);
}

export async function verifyPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { orderId, razorpayPaymentId, razorpaySignature } = req.body as {
    orderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  };
  await paymentsService.verifyClientPayment(
    req.user!.userId,
    orderId,
    razorpayPaymentId,
    razorpaySignature
  );
  const status = await paymentsService.getPaymentStatus(req.user!.userId);
  success(res, status, 'Payment verified');
}

export async function testComplete(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { orderId } = req.body as { orderId: string };
  await paymentsService.completeTestPayment(req.user!.userId, orderId);
  const status = await paymentsService.getPaymentStatus(req.user!.userId);
  success(res, status, 'Test payment completed');
}

export async function getOrderStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const orderId = String(req.params.orderId || '');
  if (!orderId) {
    res.status(400).json({ success: false, message: 'orderId is required' });
    return;
  }
  const data = await paymentsService.getOrderStatus(req.user!.userId, orderId);
  success(res, data);
}
