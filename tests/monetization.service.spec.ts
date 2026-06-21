import { vi, describe, it, expect, beforeEach } from 'vitest';
import { query } from '../src/config/database';
import { trackAction, getNudge, checkQuestionsLimit, checkBattlesLimit } from '../src/modules/monetization/monetization.service';
import { geminiService } from '../src/modules/ai/gemini.service';
import { remoteConfigService } from '../src/modules/config/remote-config.service';

// Mock the database query helper
vi.mock('../src/config/database', () => {
  return {
    query: vi.fn(),
  };
});

// Mock Remote Config Service
vi.mock('../src/modules/config/remote-config.service', () => {
  return {
    remoteConfigService: {
      getRow: vi.fn().mockResolvedValue({
        ads_enabled: true,
        admob_banner_unit_id: 'banner-id',
        admob_rewarded_unit_id: 'rewarded-id',
        admob_interstitial_unit_id: 'interstitial-id',
        banner_ads_enabled: true,
        interstitial_ads_enabled: true,
        rewarded_ads_enabled: true,
      }),
    },
  };
});

describe('MonetizationService - Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('trackAction', () => {
    it('should increment click count and add to purchase intent score', async () => {
      const mockQuery = query as any;

      // Mock database SELECT and UPDATE returns
      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT purchase_intent_score')) {
          return Promise.resolve({
            rows: [{ purchase_intent_score: 10, premium_click_count: 2 }],
          });
        }
        return Promise.resolve({ rows: [] });
      });

      const res = await trackAction('user-id', 'open_plans_page');

      expect(res.premiumClickCount).toBe(3); // 2 + 1
      expect(res.purchaseIntentScore).toBe(25); // 10 + 15
    });

    it('should cap purchase intent score at 100', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT purchase_intent_score')) {
          return Promise.resolve({
            rows: [{ purchase_intent_score: 90, premium_click_count: 5 }],
          });
        }
        return Promise.resolve({ rows: [] });
      });

      const res = await trackAction('user-id', 'click_founding_member'); // +25 -> should cap at 100

      expect(res.purchaseIntentScore).toBe(100);
      expect(res.premiumClickCount).toBe(6);
    });

    it('should throw error for invalid actions', async () => {
      await expect(trackAction('user-id', 'invalid_action')).rejects.toThrow('Invalid monetization action');
    });
  });

  describe('getNudge', () => {
    it('should return none for premium users', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: true, target_exam: 'neet', current_streak: 5, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');
      expect(nudge.action).toBe('none');
    });

    it('should trigger limit block if user played 20+ questions today', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 5, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '20' }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');
      expect(nudge.action).toBe('trigger_limit_block');
      expect((nudge as any).limitType).toBe('questions');
    });

    it('should trigger limit block if user played 2+ battles today', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 5, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '0' }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '2' }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');
      expect(nudge.action).toBe('trigger_limit_block');
      expect((nudge as any).limitType).toBe('battles');
    });

    it('should return trigger_ads fallback by default for free user', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 0, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '0' }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '0' }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');

      expect(nudge.action).toBe('trigger_ads');
      expect((nudge as any).adConfig).toBeDefined();
      expect((nudge as any).adConfig.bannerUnitId).toBe('banner-id');
    });

    it('should trigger personalized AI nudge if intent score >= 50 and last nudge was > 24h ago', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 0, last_played_at: null, purchase_intent_score: 60, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '0' }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '0' }] });
        }
        if (sqlNormalized.includes('user_question_mistakes')) {
          return Promise.resolve({ rows: [{ name: 'Physics' }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const mockNudgeMsg = 'Crack NEET with premium Physics details!';
      const spy = vi.spyOn(geminiService, 'generateNudgeMessage').mockResolvedValue(mockNudgeMsg);

      const nudge = await getNudge('user-id');

      expect(spy).toHaveBeenCalled();
      expect(nudge.action).toBe('show_personalized_nudge');
      expect((nudge as any).message).toBe(mockNudgeMsg);
    });

    it('should return none (no ads) if user registered less than 3 days ago', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 0, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date() }], // registered just now
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '0' }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '0' }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');
      expect(nudge.action).toBe('none');
    });

    it('should allow more than 20 questions if user purchased extra questions limit', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 0, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        if (sqlNormalized.includes('SELECT extra_questions, extra_battles')) {
          return Promise.resolve({
            rows: [{ extra_questions: 10, extra_battles: 0 }],
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '25' }] }); // Played 25, allowed is 20 + 10 = 30 -> no block
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '0' }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');
      expect(nudge.action).toBe('trigger_ads'); // No block, falls back to ads
    });

    it('should allow more than 2 battles if user purchased extra battles limit', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, is_premium')) {
          return Promise.resolve({
            rows: [{ name: 'Amit', is_premium: false, target_exam: 'neet', current_streak: 0, last_played_at: null, purchase_intent_score: 10, last_nudge_at: null, created_at: new Date('2026-06-01') }],
          });
        }
        if (sqlNormalized.includes('SELECT extra_questions, extra_battles')) {
          return Promise.resolve({
            rows: [{ extra_questions: 0, extra_battles: 2 }],
          });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '0' }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '3' }] }); // Played 3, allowed is 2 + 2 = 4 -> no block
        }
        return Promise.resolve({ rows: [] });
      });

      const nudge = await getNudge('user-id');
      expect(nudge.action).toBe('trigger_ads'); // No block, falls back to ads
    });
  });

  describe('checkQuestionsLimit', () => {
    it('should return blocked false for premium users', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({ rows: [{ is_premium: true }] });
      const res = await checkQuestionsLimit('user-id');
      expect(res.blocked).toBe(false);
      expect(res.allowed).toBe(Infinity);
    });

    it('should block if free user has played more than allowed questions', async () => {
      const mockQuery = query as any;
      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT is_premium')) {
          return Promise.resolve({ rows: [{ is_premium: false }] });
        }
        if (sqlNormalized.includes('SELECT extra_questions')) {
          return Promise.resolve({ rows: [{ extra_questions: 10 }] });
        }
        if (sqlNormalized.includes('SELECT SUM(total_questions)')) {
          return Promise.resolve({ rows: [{ sum: '35' }] }); // allowed is 20 + 10 = 30
        }
        return Promise.resolve({ rows: [] });
      });

      const res = await checkQuestionsLimit('user-id');
      expect(res.blocked).toBe(true);
      expect(res.played).toBe(35);
      expect(res.allowed).toBe(30);
    });
  });

  describe('checkBattlesLimit', () => {
    it('should return blocked false for premium users', async () => {
      const mockQuery = query as any;
      mockQuery.mockResolvedValueOnce({ rows: [{ is_premium: true }] });
      const res = await checkBattlesLimit('user-id');
      expect(res.blocked).toBe(false);
      expect(res.allowed).toBe(Infinity);
    });

    it('should block if free user has played more than allowed battles', async () => {
      const mockQuery = query as any;
      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT is_premium')) {
          return Promise.resolve({ rows: [{ is_premium: false }] });
        }
        if (sqlNormalized.includes('SELECT extra_battles')) {
          return Promise.resolve({ rows: [{ extra_battles: 2 }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*) as count FROM live_battle_sessions')) {
          return Promise.resolve({ rows: [{ count: '5' }] }); // allowed is 2 + 2 = 4
        }
        return Promise.resolve({ rows: [] });
      });

      const res = await checkBattlesLimit('user-id');
      expect(res.blocked).toBe(true);
      expect(res.played).toBe(5);
      expect(res.allowed).toBe(4);
    });
  });
});

