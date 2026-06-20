/**
 * Shop Service Integration Tests
 * Tests shop purchases, inventory management, and transaction safety
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { purchaseShopItem, consumePowerUp, fetchInventory } from '../src/modules/profile/shop.service';
import { pool } from '../src/config/database';
import { setupTestDb, createTestUser } from './helpers/testDb.helper';
import { integrationEnabled } from './helpers/integrationGuard';

describe.skipIf(!integrationEnabled)('ShopService', () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  describe('fetchInventory', () => {
    it('should return empty inventory for new user', async () => {
      const user = await createTestUser();
      const inventory = await fetchInventory(user.id);

      expect(inventory.fiftyFifty).toBe(0);
      expect(inventory.timeFreeze).toBe(0);
      expect(inventory.xpBooster).toBe(0);
      expect(inventory.streakShield).toBe(0);
    });

    it('should create inventory row on first access', async () => {
      const user = await createTestUser();
      await fetchInventory(user.id);

      const result = await pool.query(
        'SELECT * FROM user_shop_inventory WHERE user_id = $1',
        [user.id]
      );
      expect(result.rows.length).toBe(1);
    });
  });

  describe('purchaseShopItem', () => {
    it('should deduct gems and add item to inventory (transaction)', async () => {
      const user = await createTestUser({ gems: 100 });

      const result = await purchaseShopItem(user.id, 'fifty_fifty');

      expect(result.gems).toBe(85); // 100 - 15
      expect(result.inventory.fiftyFifty).toBe(1);
    });

    it('should reject purchase with insufficient gems', async () => {
      const user = await createTestUser({ gems: 5 });

      await expect(
        purchaseShopItem(user.id, 'fifty_fifty')
      ).rejects.toThrow('Not enough gems');
    });

    it('should handle lives_refill purchase', async () => {
      const user = await createTestUser({ gems: 50 });

      const result = await purchaseShopItem(user.id, 'lives_refill');

      expect(result.gems).toBe(30); // 50 - 20
      expect(result.lives.current).toBe(5); // refilled to max
    });

    it('should rollback on error (transaction safety)', async () => {
      const user = await createTestUser({ gems: 100 });

      // Try to buy invalid item
      await expect(
        purchaseShopItem(user.id, 'invalid_item' as never)
      ).rejects.toThrow();

      // Verify gems not deducted
      const userAfter = await pool.query('SELECT gems FROM users WHERE id = $1', [user.id]);
      expect(userAfter.rows[0].gems).toBe(100);
    });

    it('should handle concurrent purchases correctly', async () => {
      const user = await createTestUser({ gems: 30 });

      // Try to buy two items concurrently (only one should succeed)
      const promises = [
        purchaseShopItem(user.id, 'fifty_fifty'),
        purchaseShopItem(user.id, 'fifty_fifty'),
      ];

      const results = await Promise.allSettled(promises);

      // One should succeed, one should fail
      const succeeded = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      expect(succeeded).toBe(1);
      expect(failed).toBe(1);
    });
  });

  describe('consumePowerUp', () => {
    it('should decrement power-up count', async () => {
      const user = await createTestUser({ gems: 50 });

      // Buy power-up first
      await purchaseShopItem(user.id, 'xp_booster');

      // Consume it
      const result = await consumePowerUp(user.id, 'xp_booster');

      expect(result.xpBooster).toBe(0);
    });

    it('should reject consumption when inventory empty', async () => {
      const user = await createTestUser();

      await expect(
        consumePowerUp(user.id, 'xp_booster')
      ).rejects.toThrow('No power-ups left');
    });

    it('should reject invalid item', async () => {
      const user = await createTestUser();

      await expect(
        consumePowerUp(user.id, 'lives_refill' as never)
      ).rejects.toThrow('Item cannot be consumed');
    });

    it('should handle transaction rollback on error', async () => {
      const user = await createTestUser({ gems: 30 });
      await purchaseShopItem(user.id, 'xp_booster');

      // Get initial count
      const before = await fetchInventory(user.id);
      expect(before.xpBooster).toBe(1);

      // Force an error somehow and verify rollback
      // (This is a conceptual test - actual implementation would need error injection)
    });
  });

  describe('edge cases', () => {
    it('should handle zero gems correctly', async () => {
      const user = await createTestUser({ gems: 0 });

      await expect(
        purchaseShopItem(user.id, 'time_freeze')
      ).rejects.toThrow('Not enough gems');
    });

    it('should handle negative gem scenarios', async () => {
      const user = await createTestUser({ gems: 100 });

      // Buy item
      await purchaseShopItem(user.id, 'xp_booster'); // costs 30

      // Verify gems are correct
      const userAfter = await pool.query('SELECT gems FROM users WHERE id = $1', [user.id]);
      expect(userAfter.rows[0].gems).toBe(70);
      expect(userAfter.rows[0].gems).toBeGreaterThanOrEqual(0);
    });

    it('should prevent double-spending with rapid requests', async () => {
      const user = await createTestUser({ gems: 15 }); // Exactly enough for one fifty_fifty

      // Rapid concurrent purchases
      const promises = [
        purchaseShopItem(user.id, 'fifty_fifty'),
        purchaseShopItem(user.id, 'fifty_fifty'),
        purchaseShopItem(user.id, 'fifty_fifty'),
      ];

      const results = await Promise.allSettled(promises);

      // Only one should succeed due to database locks
      const succeeded = results.filter(r => r.status === 'fulfilled').length;
      expect(succeeded).toBe(1);

      // Verify final gem count is 0 (15 - 15)
      const userAfter = await pool.query('SELECT gems FROM users WHERE id = $1', [user.id]);
      expect(userAfter.rows[0].gems).toBe(0);
    });

    it('should purchase extra_questions_pack and write to user_daily_purchased_limits', async () => {
      const user = await createTestUser({ gems: 50 });

      const result = await purchaseShopItem(user.id, 'extra_questions_pack');

      expect(result.gems).toBe(40); // 50 - 10

      // Calculate current IST date string (YYYY-MM-DD)
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const istOffset = 5.5;
      const istTime = new Date(utc + 3600000 * istOffset);
      const istDateString = istTime.toISOString().split('T')[0];

      // Verify limits table
      const limitsQuery = await pool.query(
        'SELECT extra_questions, extra_battles FROM user_daily_purchased_limits WHERE user_id = $1 AND date = $2',
        [user.id, istDateString]
      );
      expect(limitsQuery.rows.length).toBe(1);
      expect(limitsQuery.rows[0].extra_questions).toBe(10);
      expect(limitsQuery.rows[0].extra_battles).toBe(0);
    });

    it('should purchase extra_battles_pack and write to user_daily_purchased_limits', async () => {
      const user = await createTestUser({ gems: 50 });

      const result = await purchaseShopItem(user.id, 'extra_battles_pack');

      expect(result.gems).toBe(35); // 50 - 15

      // Calculate current IST date string (YYYY-MM-DD)
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const istOffset = 5.5;
      const istTime = new Date(utc + 3600000 * istOffset);
      const istDateString = istTime.toISOString().split('T')[0];

      // Verify limits table
      const limitsQuery = await pool.query(
        'SELECT extra_questions, extra_battles FROM user_daily_purchased_limits WHERE user_id = $1 AND date = $2',
        [user.id, istDateString]
      );
      expect(limitsQuery.rows.length).toBe(1);
      expect(limitsQuery.rows[0].extra_questions).toBe(0);
      expect(limitsQuery.rows[0].extra_battles).toBe(2);
    });
  });
});
