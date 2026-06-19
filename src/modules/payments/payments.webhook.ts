import type { Request, Response } from 'express';
import * as paymentsService from './payments.service';
import { logger } from '../../config/logger';

export async function razorpayWebhook(req: Request, res: Response): Promise<void> {
  const raw = req.body as Buffer;
  if (!Buffer.isBuffer(raw)) {
    res.status(400).json({ success: false, message: 'Invalid body' });
    return;
  }
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  try {
    await paymentsService.handleRazorpayWebhook(raw, signature);
    res.json({ success: true });
  } catch (e) {
    logger.warn('Razorpay webhook failed', {
      error: e instanceof Error ? e.message : String(e),
    });
    const status =
      e && typeof e === 'object' && 'status' in e ? Number((e as { status: number }).status) : 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      success: false,
      message: e instanceof Error ? e.message : 'Webhook error',
    });
  }
}

export async function revenuecatWebhook(req: Request, res: Response): Promise<void> {
  try {
    await paymentsService.handleRevenueCatWebhook(req.body);
    res.json({ success: true });
  } catch (e) {
    logger.warn('RevenueCat webhook failed', {
      error: e instanceof Error ? e.message : String(e),
    });
    res.status(500).json({
      success: false,
      message: e instanceof Error ? e.message : 'Webhook error',
    });
  }
}
