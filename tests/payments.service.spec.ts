import { vi, describe, it, expect, beforeEach } from 'vitest';
import { query } from '../src/config/database';
import { getPaymentStatus, getOrderStatus } from '../src/modules/payments/payments.service';

// Mock the database query helper
vi.mock('../src/config/database', () => {
  return {
    query: vi.fn(),
    pool: {
      connect: vi.fn(),
    },
  };
});

// Mock Remote Config Service
vi.mock('../src/modules/config/remote-config.service', () => {
  return {
    remoteConfigService: {
      getPaymentConfig: vi.fn().mockResolvedValue({
        paymentsTestMode: true,
        razorpayEnabled: true,
        googlePlayIapEnabled: false,
        appleIapEnabled: false,
        gemPacks: [],
        subscriptionPlans: [],
      }),
    },
  };
});

describe('PaymentsService - Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getPaymentStatus - Grace Period Logic', () => {
    it('should return active premium and no grace period if premium_until is in the future', async () => {
      const mockQuery = query as any;
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 10); // 10 days in future

      mockQuery.mockResolvedValueOnce({
        rows: [{ is_premium: true, premium_plan: 'premium', premium_until: futureDate }],
      });

      const res = await getPaymentStatus('user-id');
      expect(res.isPremium).toBe(true);
      expect(res.inGracePeriod).toBe(false);
      expect(res.premiumPlan).toBe('premium');
    });

    it('should return active premium and inGracePeriod: true if premium_until is expired by 1 day', async () => {
      const mockQuery = query as any;
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1); // 1 day ago

      mockQuery.mockResolvedValueOnce({
        rows: [{ is_premium: true, premium_plan: 'premium', premium_until: yesterday }],
      });

      const res = await getPaymentStatus('user-id');
      expect(res.isPremium).toBe(true);
      expect(res.inGracePeriod).toBe(true);
      expect(res.premiumPlan).toBe('premium');
    });

    it('should downgrade and return isPremium: false if premium_until is expired by 4 days', async () => {
      const mockQuery = query as any;
      const fourDaysAgo = new Date();
      fourDaysAgo.setDate(fourDaysAgo.getDate() - 4); // 4 days ago

      mockQuery.mockResolvedValueOnce({
        rows: [{ is_premium: true, premium_plan: 'premium', premium_until: fourDaysAgo }],
      });
      mockQuery.mockResolvedValueOnce({ rows: [] }); // For the UPDATE query

      const res = await getPaymentStatus('user-id');
      expect(res.isPremium).toBe(false);
      expect(res.inGracePeriod).toBe(false);
      expect(res.premiumPlan).toBeNull();
      expect(mockQuery).toHaveBeenCalledTimes(2); // SELECT + UPDATE
    });
  });

  describe('getOrderStatus', () => {
    it('should return status for a valid order belonging to the user', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({
        rows: [{ status: 'paid', user_id: 'user-id' }],
      });

      const res = await getOrderStatus('user-id', 'order-id');
      expect(res.orderId).toBe('order-id');
      expect(res.status).toBe('paid');
    });

    it('should throw 403 Forbidden if order belongs to a different user', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({
        rows: [{ status: 'paid', user_id: 'other-user-id' }],
      });

      await expect(getOrderStatus('user-id', 'order-id')).rejects.toThrow('Unauthorized');
    });

    it('should throw 404 Not Found if order does not exist', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({
        rows: [],
      });

      await expect(getOrderStatus('user-id', 'order-id')).rejects.toThrow('Order not found');
    });
  });
});
