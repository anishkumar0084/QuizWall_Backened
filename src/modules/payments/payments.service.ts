import crypto from 'crypto';
import type { PoolClient } from 'pg';
import { pool, query } from '../../config/database';
import { logger } from '../../config/logger';
import { remoteConfigService } from '../config/remote-config.service';
import { HttpError } from '../../utils/httpError';
import type {
  CreateOrderResponse,
  PaymentProductType,
  PaymentStatusResponse,
} from './payment.types';

async function getPaymentConfig() {
  return remoteConfigService.getPaymentConfig();
}

export async function getPaymentStatus(userId: string): Promise<PaymentStatusResponse> {
  const cfg = await getPaymentConfig();
  const u = await query<{ is_premium: boolean; premium_plan: string | null; premium_until: Date | null }>(
    `SELECT is_premium, premium_plan, premium_until FROM users WHERE id = $1`,
    [userId]
  );
  if (u.rows.length === 0) throw new HttpError(404, 'User not found');
  const row = u.rows[0]!;
  let isPremium = Boolean(row.is_premium);
  const until = row.premium_until;
  let inGracePeriod = false;

  if (until && until.getTime() < Date.now()) {
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    if (Date.now() - until.getTime() < threeDaysMs) {
      isPremium = true;
      inGracePeriod = true;
    } else {
      isPremium = false;
      await query(`UPDATE users SET is_premium = false, premium_plan = NULL WHERE id = $1`, [userId]);
    }
  }

  return {
    isPremium,
    premiumPlan: isPremium ? row.premium_plan : null,
    premiumUntil: until ? until.toISOString() : null,
    inGracePeriod,
    paymentsTestMode: cfg.paymentsTestMode,
    razorpayEnabled: cfg.razorpayEnabled,
    googlePlayIapEnabled: cfg.googlePlayIapEnabled,
    appleIapEnabled: cfg.appleIapEnabled,
  };
}

function buildCheckoutUrl(base: string, orderId: string, razorpayOrderId: string | null): string | null {
  const b = base.trim();
  if (!b) return null;
  const url = new URL(b.includes('://') ? b : `https://${b}`);
  url.searchParams.set('orderId', orderId);
  if (razorpayOrderId) url.searchParams.set('razorpay_order_id', razorpayOrderId);
  return url.toString();
}

async function createRazorpayOrder(
  keyId: string,
  keySecret: string,
  amountPaise: number,
  receipt: string
): Promise<string> {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: receipt.slice(0, 40),
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new HttpError(502, `Razorpay order failed: ${text.slice(0, 200)}`);
  }
  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new HttpError(502, 'Razorpay returned no order id');
  return data.id;
}

export async function createPaymentOrder(
  userId: string,
  productType: PaymentProductType,
  productId: string
): Promise<CreateOrderResponse> {
  const cfg = await getPaymentConfig();
  const pid = productId.trim();
  let amountPaise = 0;
  let gemsGranted = 0;
  let premiumPlan: string | null = null;
  let premiumUntil: Date | null = null;

  if (productType === 'gem_pack') {
    const pack = cfg.gemPacks.find((p) => p.id === pid);
    if (!pack) throw new HttpError(400, 'Unknown gem pack');
    amountPaise = pack.priceInr * 100;
    gemsGranted = pack.gems;
  } else {
    const plan = cfg.subscriptionPlans.find((p) => p.id === pid);
    if (!plan) throw new HttpError(400, 'Unknown subscription plan');
    amountPaise = plan.priceInr * 100;
    premiumPlan = plan.planType;
    const until = new Date();
    until.setDate(until.getDate() + plan.durationDays);
    premiumUntil = until;
  }

  const useRazorpay = cfg.razorpayEnabled && cfg.razorpayKeyId && cfg.razorpayKeySecret;
  if (!useRazorpay && !cfg.paymentsTestMode) {
    throw new HttpError(503, 'Payments are not configured. Enable Razorpay or test mode in admin.');
  }

  const ins = await query<{ id: string }>(
    `INSERT INTO payment_orders (user_id, product_type, product_id, amount_paise, gems_granted, premium_plan, premium_until)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [userId, productType, pid, amountPaise, gemsGranted, premiumPlan, premiumUntil]
  );
  const orderId = ins.rows[0]!.id;

  let razorpayOrderId: string | null = null;
  if (useRazorpay) {
    razorpayOrderId = await createRazorpayOrder(
      cfg.razorpayKeyId,
      cfg.razorpayKeySecret,
      amountPaise,
      orderId
    );
    await query(`UPDATE payment_orders SET razorpay_order_id = $2 WHERE id = $1`, [orderId, razorpayOrderId]);
  }

  return {
    orderId,
    razorpayOrderId,
    amountPaise,
    currency: 'INR',
    productType,
    productId: pid,
    checkoutUrl: buildCheckoutUrl(cfg.checkoutBaseUrl, orderId, razorpayOrderId),
    keyId: useRazorpay ? cfg.razorpayKeyId : null,
    testMode: cfg.paymentsTestMode,
  };
}

async function fulfillOrder(client: PoolClient, orderId: string): Promise<void> {
  const r = await client.query<{
    user_id: string;
    product_type: PaymentProductType;
    gems_granted: number;
    premium_plan: string | null;
    premium_until: Date | null;
    status: string;
  }>(`SELECT user_id, product_type, gems_granted, premium_plan, premium_until, status
      FROM payment_orders WHERE id = $1 FOR UPDATE`, [orderId]);
  if (r.rows.length === 0) throw new HttpError(404, 'Order not found');
  const row = r.rows[0]!;
  if (row.status === 'paid') return;

  if (row.product_type === 'gem_pack' && row.gems_granted > 0) {
    await client.query(`UPDATE users SET gems = COALESCE(gems, 0) + $2 WHERE id = $1`, [
      row.user_id,
      row.gems_granted,
    ]);
  }
  if (row.product_type === 'subscription' && row.premium_plan) {
    await client.query(
      `UPDATE users SET is_premium = true, premium_plan = $2, premium_until = $3 WHERE id = $1`,
      [row.user_id, row.premium_plan, row.premium_until]
    );
  }
  await client.query(
    `UPDATE payment_orders SET status = 'paid', paid_at = NOW() WHERE id = $1`,
    [orderId]
  );
}

export async function completeTestPayment(userId: string, orderId: string): Promise<void> {
  const cfg = await getPaymentConfig();
  if (!cfg.paymentsTestMode) {
    throw new HttpError(403, 'Test payments are disabled');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const own = await client.query(`SELECT id FROM payment_orders WHERE id = $1 AND user_id = $2`, [
      orderId,
      userId,
    ]);
    if (own.rows.length === 0) throw new HttpError(404, 'Order not found');
    await fulfillOrder(client, orderId);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | undefined): Promise<void> {
  const cfg = await getPaymentConfig();
  if (!cfg.razorpayWebhookSecret) {
    throw new HttpError(503, 'Webhook secret not configured');
  }
  const expected = crypto
    .createHmac('sha256', cfg.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');
  if (!signature || signature !== expected) {
    throw new HttpError(401, 'Invalid webhook signature');
  }

  const payload = JSON.parse(rawBody.toString('utf8')) as {
    event?: string;
    payload?: { payment?: { entity?: { order_id?: string; status?: string } } };
  };
  if (payload.event !== 'payment.captured') return;
  const razorpayOrderId = payload.payload?.payment?.entity?.order_id;
  if (!razorpayOrderId) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<{ id: string }>(
      `SELECT id FROM payment_orders WHERE razorpay_order_id = $1 FOR UPDATE`,
      [razorpayOrderId]
    );
    if (found.rows.length === 0) {
      await client.query('COMMIT');
      return;
    }
    await fulfillOrder(client, found.rows[0]!.id);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function verifyClientPayment(
  userId: string,
  orderId: string,
  razorpayPaymentId: string,
  razorpaySignature: string
): Promise<void> {
  const cfg = await getPaymentConfig();
  if (!cfg.razorpayKeySecret) throw new HttpError(503, 'Razorpay not configured');

  const ord = await query<{ razorpay_order_id: string | null; user_id: string }>(
    `SELECT razorpay_order_id, user_id FROM payment_orders WHERE id = $1`,
    [orderId]
  );
  if (ord.rows.length === 0 || ord.rows[0]!.user_id !== userId) {
    throw new HttpError(404, 'Order not found');
  }
  const rpOrderId = ord.rows[0]!.razorpay_order_id;
  if (!rpOrderId) throw new HttpError(400, 'Not a Razorpay order');

  const expected = crypto
    .createHmac('sha256', cfg.razorpayKeySecret)
    .update(`${rpOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  if (expected !== razorpaySignature) {
    throw new HttpError(400, 'Invalid payment signature');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await fulfillOrder(client, orderId);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function getOrderStatus(userId: string, orderId: string): Promise<{ orderId: string; status: string }> {
  const r = await query<{ status: string; user_id: string }>(
    `SELECT status, user_id FROM payment_orders WHERE id = $1`,
    [orderId]
  );
  if (r.rows.length === 0) {
    throw new HttpError(404, 'Order not found');
  }
  if (r.rows[0]!.user_id !== userId) {
    throw new HttpError(403, 'Unauthorized');
  }
  return {
    orderId,
    status: r.rows[0]!.status,
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleRevenueCatWebhook(body: unknown): Promise<void> {
  const payload = (body && typeof body === 'object' ? body : {}) as {
    event?: {
      id?: string;
      type?: string;
      app_user_id?: string;
      original_app_user_id?: string;
      product_id?: string;
      expiration_at_ms?: number | null;
    };
  };
  const rcEvent = payload.event;
  if (!rcEvent) {
    throw new HttpError(400, 'Invalid webhook payload structure');
  }

  const eventId = typeof rcEvent.id === 'string' ? rcEvent.id.trim() : '';
  const type = typeof rcEvent.type === 'string' ? rcEvent.type.trim() : '';
  const rawUserId =
    typeof rcEvent.app_user_id === 'string' ? rcEvent.app_user_id.trim() : '';
  const fallbackUserId =
    typeof rcEvent.original_app_user_id === 'string' ? rcEvent.original_app_user_id.trim() : '';
  const userId = UUID_REGEX.test(rawUserId)
    ? rawUserId
    : UUID_REGEX.test(fallbackUserId)
      ? fallbackUserId
      : '';
  const productId = typeof rcEvent.product_id === 'string' ? rcEvent.product_id.trim() : '';

  logger.info('Processing RevenueCat webhook', { eventId, type, rawUserId, productId });

  if (!userId) {
    logger.warn('RevenueCat webhook ignored — app_user_id is not a valid UUID', {
      eventId,
      type,
      rawUserId,
    });
    return;
  }

  const cfg = await getPaymentConfig();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Idempotency guard so retried webhooks never double-grant gems
    if (eventId) {
      const inserted = await client.query(
        `INSERT INTO revenuecat_webhook_events (event_id, event_type, user_id, product_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [eventId, type || 'unknown', userId, productId || null]
      );
      if (inserted.rows.length === 0) {
        logger.info('Duplicate RevenueCat webhook event skipped', { eventId });
        await client.query('COMMIT');
        return;
      }
    }

    // Verify if user exists
    const userCheck = await client.query(`SELECT id FROM users WHERE id = $1`, [userId]);
    if (userCheck.rows.length === 0) {
      logger.warn('User from RevenueCat webhook not found in DB', { userId, eventId });
      await client.query('COMMIT');
      return;
    }

    if (type === 'NON_SUBSCRIPTION_PURCHASE') {
      // Resolve gem count from remote config first, fallback to SKU heuristics
      const matchedPack = cfg.gemPacks.find(
        (p) =>
          p.id === productId ||
          (p.playProductId && p.playProductId === productId) ||
          (p.appStoreProductId && p.appStoreProductId === productId)
      );
      let gemsGranted = matchedPack ? matchedPack.gems : 0;
      if (gemsGranted === 0 && productId) {
        if (productId.includes('1200')) {
          gemsGranted = 1200;
        } else if (productId.includes('500')) {
          gemsGranted = 500;
        } else if (productId.includes('80')) {
          gemsGranted = 80;
        } else {
          logger.warn('Unknown gems pack product ID', { productId });
        }
      }

      if (gemsGranted > 0) {
        await client.query(
          `UPDATE users SET gems = COALESCE(gems, 0) + $2, updated_at = NOW() WHERE id = $1`,
          [userId, gemsGranted]
        );
        logger.info('Gems granted to user via RevenueCat', { userId, gemsGranted, productId });
      }
    } else if (
      type === 'INITIAL_PURCHASE' ||
      type === 'RENEWAL' ||
      type === 'PRODUCT_CHANGE' ||
      type === 'UNCANCELLATION'
    ) {
      // Subscription activated or renewed
      const premiumUntil = rcEvent.expiration_at_ms ? new Date(rcEvent.expiration_at_ms) : null;
      const matchedPlan = cfg.subscriptionPlans.find(
        (p) =>
          p.id === productId ||
          (p.playProductId && p.playProductId === productId) ||
          (p.appStoreProductId && p.appStoreProductId === productId)
      );
      const planType =
        matchedPlan?.planType ??
        (productId.toLowerCase().includes('pro') ? 'pro' : 'premium');
      await client.query(
        `UPDATE users SET is_premium = true, premium_plan = $2, premium_until = $3, updated_at = NOW() WHERE id = $1`,
        [userId, planType, premiumUntil]
      );
      logger.info(`${planType.toUpperCase()} subscription activated/renewed via RevenueCat`, {
        userId,
        premiumUntil,
      });
    } else if (type === 'EXPIRATION') {
      // Only revoke access on actual EXPIRATION (CANCELLATION still has remaining paid period!)
      await client.query(
        `UPDATE users SET is_premium = false, premium_plan = NULL, premium_until = NULL, updated_at = NOW() WHERE id = $1`,
        [userId]
      );
      logger.info('Premium subscription expired via RevenueCat', { userId });
    }

    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

