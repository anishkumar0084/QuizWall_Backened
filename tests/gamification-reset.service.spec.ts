import { vi, describe, it, expect, beforeEach } from 'vitest';
import { query } from '../src/config/database';
import {
  aiEngagementService,
  getISTDateString,
  getISTMondayDateString,
} from '../src/services/ai-engagement.service';
import { invalidateLeaderboardCaches } from '../src/modules/leaderboard/leaderboard.service';

// Mock database query
vi.mock('../src/config/database', () => {
  return {
    query: vi.fn(),
  };
});

// Mock fcm-admin sendNotificationToUser
vi.mock('../src/modules/notifications/fcm-admin.service', () => {
  return {
    sendNotificationToUser: vi.fn().mockResolvedValue({ success: true }),
  };
});

// Mock leaderboard invalidateLeaderboardCaches
vi.mock('../src/modules/leaderboard/leaderboard.service', () => {
  return {
    invalidateLeaderboardCaches: vi.fn().mockResolvedValue(undefined),
  };
});

describe('Gamification Resets & Rewards - Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Timezone helpers', () => {
    it('should convert UTC dates to correct IST date strings', () => {
      // 2026-06-09 00:30 IST is 2026-06-08 19:00 UTC
      const d1 = new Date(Date.UTC(2026, 5, 8, 19, 0, 0));
      expect(getISTDateString(d1)).toBe('2026-06-09');

      // 2026-06-08 23:30 IST is 2026-06-08 18:00 UTC
      const d2 = new Date(Date.UTC(2026, 5, 8, 18, 0, 0));
      expect(getISTDateString(d2)).toBe('2026-06-08');
    });

    it('should find correct Monday of the week in IST', () => {
      // Sunday, June 14, 2026 in IST is UTC Saturday June 13, 19:00 UTC
      const sun = new Date(Date.UTC(2026, 5, 13, 19, 0, 0)); // Sunday June 14, 00:30 IST
      expect(getISTMondayDateString(sun)).toBe('2026-06-08');

      // Monday, June 8, 2026 in IST is UTC June 8, 00:30 IST (June 7, 19:00 UTC)
      const mon = new Date(Date.UTC(2026, 5, 7, 19, 0, 0));
      expect(getISTMondayDateString(mon)).toBe('2026-06-08');

      // Tuesday, June 9, 2026 in IST is UTC June 8, 19:00 UTC
      const tue = new Date(Date.UTC(2026, 5, 8, 19, 0, 0));
      expect(getISTMondayDateString(tue)).toBe('2026-06-08');
    });
  });

  describe('processDailyReset', () => {
    it('should skip if daily reset has already run for the given IST date', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({
        rows: [{ last_period_key: '2026-06-09' }],
      });

      await (aiEngagementService as any).processDailyReset('2026-06-09');

      // Should only do SELECT query, no UPDATE/INSERT
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockQuery.mock.calls[0][0]).toContain('SELECT last_period_key');
    });

    it('should reset streaks and insert reset log if not run yet', async () => {
      const mockQuery = query as any;
      
      // 1. SELECT log query -> returns empty (not run yet)
      mockQuery.mockResolvedValueOnce({ rows: [] });
      // 2. UPDATE users query -> returns row count updated
      mockQuery.mockResolvedValueOnce({ rowCount: 5 });
      // 3. INSERT log query -> returns success
      mockQuery.mockResolvedValueOnce({ rows: [] });

      await (aiEngagementService as any).processDailyReset('2026-06-09');

      expect(mockQuery).toHaveBeenCalledTimes(3);
      
      // Assert UPDATE users
      expect(mockQuery.mock.calls[1][0]).toContain('UPDATE users');
      expect(mockQuery.mock.calls[1][0]).toContain('current_streak = 0');
      
      // Assert INSERT reset logs
      expect(mockQuery.mock.calls[2][0]).toContain('INSERT INTO gamification_reset_logs');
      expect(mockQuery.mock.calls[2][1]).toEqual(['2026-06-09']);
    });
  });

  describe('processWeeklyReset', () => {
    it('should skip if weekly reset has already run for this Monday key', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({
        rows: [{ last_period_key: '2026-06-08' }],
      });

      await (aiEngagementService as any).processWeeklyReset('2026-06-08');

      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockQuery.mock.calls[0][0]).toContain('SELECT last_period_key');
    });

    it('should reward winners, truncate leaderboard, and insert reset logs', async () => {
      const mockQuery = query as any;

      // 1. SELECT log query -> empty (not run)
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      // 2. SELECT winners query -> return 3 winners (1st, 2nd, 3rd) for neet and jee
      mockQuery.mockResolvedValueOnce({
        rows: [
          { user_id: 'u-1', target_exam: 'neet', total_score: 500, rank: '1', name: 'Winner One' },
          { user_id: 'u-2', target_exam: 'neet', total_score: 400, rank: '2', name: 'Winner Two' },
          { user_id: 'u-3', target_exam: 'neet', total_score: 300, rank: '3', name: 'Winner Three' },
        ],
      });

      // 3. UPDATE user u-1 (gold)
      mockQuery.mockResolvedValueOnce({ rows: [] });
      // 4. UPDATE user u-2 (silver)
      mockQuery.mockResolvedValueOnce({ rows: [] });
      // 5. UPDATE user u-3 (bronze)
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      // 6. TRUNCATE leaderboard
      mockQuery.mockResolvedValueOnce({ rows: [] });
      
      // 7. INSERT reset logs
      mockQuery.mockResolvedValueOnce({ rows: [] });

      await (aiEngagementService as any).processWeeklyReset('2026-06-08');

      // Assert queries
      expect(mockQuery.mock.calls[0][0]).toContain('SELECT last_period_key');
      expect(mockQuery.mock.calls[1][0]).toContain('WITH ranked AS');
      
      // Verify Gold reward
      expect(mockQuery.mock.calls[2][0]).toContain('weekly_wins_gold = weekly_wins_gold + 1');
      expect(mockQuery.mock.calls[2][0]).toContain('gems = gems + $2');
      expect(mockQuery.mock.calls[2][1]).toEqual(['u-1', 50]);
      
      // Verify Silver reward
      expect(mockQuery.mock.calls[3][0]).toContain('weekly_wins_silver = weekly_wins_silver + 1');
      expect(mockQuery.mock.calls[3][0]).toContain('gems = gems + $2');
      expect(mockQuery.mock.calls[3][1]).toEqual(['u-2', 30]);

      // Verify Bronze reward
      expect(mockQuery.mock.calls[4][0]).toContain('weekly_wins_bronze = weekly_wins_bronze + 1');
      expect(mockQuery.mock.calls[4][0]).toContain('gems = gems + $2');
      expect(mockQuery.mock.calls[4][1]).toEqual(['u-3', 15]);

      // Verify Truncate leaderboard
      expect(mockQuery.mock.calls[5][0]).toContain('TRUNCATE TABLE leaderboard');
      expect(invalidateLeaderboardCaches).toHaveBeenCalled();

      // Verify log insert
      expect(mockQuery.mock.calls[6][0]).toContain('INSERT INTO gamification_reset_logs');
      expect(mockQuery.mock.calls[6][1]).toEqual(['2026-06-08']);
    });
  });
});
