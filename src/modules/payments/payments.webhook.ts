import crypto from 'crypto';
import type { Request, Response } from 'express';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import * as paymentsService from './payments.service';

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

function verifyRevenueCatAuth(authHeader: string | undefined): boolean {
  const secret = config.REVENUECAT_WEBHOOK_SECRET;
  if (!secret) {
    if (config.NODE_ENV === 'production') {
      logger.error('REVENUECAT_WEBHOOK_SECRET is not set in production — rejecting webhook for safety');
      return false;
    }
    return true;
  }
  if (!authHeader) return false;
  const candidate = authHeader.replace(/^Bearer\s+/i, '').trim();
  const expectedBuf = Buffer.from(secret, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

export async function revenuecatWebhook(req: Request, res: Response): Promise<void> {
  if (!verifyRevenueCatAuth(req.headers.authorization)) {
    res.status(401).json({ success: false, message: 'Unauthorized webhook request' });
    return;
  }
  try {
    await paymentsService.handleRevenueCatWebhook(req.body);
    res.json({ success: true });
  } catch (e) {
    logger.warn('RevenueCat webhook failed', {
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
