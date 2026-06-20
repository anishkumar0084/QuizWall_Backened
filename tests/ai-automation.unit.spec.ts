import { vi, describe, it, expect, beforeEach } from 'vitest';
import { query } from '../src/config/database';
import { redisClient } from '../src/config/redis';
import { getQuestsOverview, claimQuestReward } from '../src/modules/quests/quests.service';
import { adminService } from '../src/modules/admin/admin.service';

// Mock config env
vi.mock('../src/config/env', () => {
  return {
    config: {
      GEMINI_API_KEY: 'test-api-key',
      GEMINI_MODEL: 'gemini-2.5-flash',
      QUIZ_SCORE_PER_CORRECT: 10,
    },
  };
});

// Mock database query
vi.mock('../src/config/database', () => {
  return {
    query: vi.fn(),
  };
});

// Mock redis client
vi.mock('../src/config/redis', () => {
  return {
    redisClient: {
      get: vi.fn(),
      set: vi.fn(),
      del: vi.fn(),
      keys: vi.fn().mockResolvedValue([]),
    },
  };
});

// Mock google-generative-ai
vi.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: vi.fn().mockImplementation(() => {
      return {
        getGenerativeModel: vi.fn().mockImplementation(() => {
          return {
            generateContent: vi.fn().mockResolvedValue({
              response: {
                text: () => JSON.stringify([
                  {
                    id: 'ai_quest_test_1',
                    tab: 'daily',
                    iconEmoji: '🧪',
                    difficulty: 'medium',
                    title: 'Chemistry Booster',
                    description: 'Solve 1 quiz in Chemistry to improve your score!',
                    target: 1,
                    rewardXp: 200,
                    rewardGems: 4,
                    condition: {
                      metric: 'category_quiz',
                      categoryId: '8d5811f5-d893-4701-b27c-9c4077ae94fd',
                    },
                  },
                  {
                    id: 'ai_quest_test_2',
                    tab: 'daily',
                    iconEmoji: '⚔️',
                    difficulty: 'hard',
                    title: 'Battle Champion',
                    description: 'Win 1 live 1v1 battle today!',
                    target: 1,
                    rewardXp: 250,
                    rewardGems: 5,
                    condition: {
                      metric: 'battle_win',
                    },
                  },
                ]),
              },
            }),
          };
        }),
      };
    }),
  };
});

describe('AI Automation & Dopamine Engagement - Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('AI Quests Overview & Progress', () => {
    it('should generate dynamic AI quests when not cached in Redis', async () => {
      const mockQuery = query as any;
      const mockRedis = redisClient as any;

      mockRedis.get.mockResolvedValue(null); // No cache hit
      mockRedis.set.mockResolvedValue('OK');

      // Database queries inside getQuestsOverview & helper functions
      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, target_exam FROM users')) {
          return Promise.resolve({ rows: [{ name: 'Aarav Sharma', target_exam: 'neet' }] });
        }
        if (sqlNormalized.includes('pk_day') || sqlNormalized.includes('pk_week')) {
          return Promise.resolve({ rows: [{ pk_day: 'day:2026-06-08', pk_week: 'week:2026-06-08' }] });
        }
        if (sqlNormalized.includes('COUNT(*)::int AS c') || sqlNormalized.includes('COUNT(*)')) {
          return Promise.resolve({ rows: [{ c: 1 }] }); // 1 quiz completed
        }
        if (sqlNormalized.includes('SELECT COALESCE(current_streak')) {
          return Promise.resolve({ rows: [{ s: 5 }] }); // 5 streak
        }
        if (sqlNormalized.includes('SELECT quest_id, period_key FROM user_quest_claims')) {
          return Promise.resolve({ rows: [] }); // No claims
        }
        if (sqlNormalized.includes('claimed_at >=') || sqlNormalized.includes('xp_granted')) {
          return Promise.resolve({ rows: [{ c: 0, xp: 0, gems: 0 }] }); // 30d summary
        }
        return Promise.resolve({ rows: [] });
      });

      const overview = await getQuestsOverview('test-user-id');
      expect(overview.quests.length).toBeGreaterThan(0);

      // Verify that AI quests are in the list
      const aiQuests = overview.quests.filter((q) => q.id.startsWith('ai_quest_'));
      expect(aiQuests.length).toBe(2);
      expect(aiQuests[0].title).toBe('Chemistry Booster');
      expect(aiQuests[0].completed).toBe(true); // Since current = 1, target = 1
    });
  });

  describe('Dopamine Chest Claims', () => {
    it('should calculate lucky multipliers and include personalized congrats message', async () => {
      const mockQuery = query as any;
      const mockRedis = redisClient as any;

      // Mock user info and quest info
      mockRedis.get.mockResolvedValue(JSON.stringify([
        {
          id: 'ai_quest_test_1',
          tab: 'daily',
          iconEmoji: '🧪',
          difficulty: 'medium',
          title: 'Chemistry Booster',
          description: 'Solve 1 quiz in Chemistry to improve your score!',
          target: 1,
          rewardXp: 200,
          rewardGems: 4,
          condition: {
            metric: 'category_quiz',
            categoryId: '8d5811f5-d893-4701-b27c-9c4077ae94fd',
          },
        }
      ]));

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('SELECT name, target_exam, gems, total_score FROM users')) {
          return Promise.resolve({ rows: [{ name: 'Aarav Sharma', target_exam: 'neet', gems: 10, total_score: 100 }] });
        }
        if (sqlNormalized.includes('pk_day') || sqlNormalized.includes('pk_week')) {
          return Promise.resolve({ rows: [{ pk_day: 'day:2026-06-08', pk_week: 'week:2026-06-08' }] });
        }
        if (sqlNormalized.includes('COUNT(*)::int AS c') || sqlNormalized.includes('COUNT(*)')) {
          return Promise.resolve({ rows: [{ c: 2 }] }); // Complete
        }
        if (sqlNormalized.includes('SELECT quest_id, period_key FROM user_quest_claims')) {
          return Promise.resolve({ rows: [] }); // Not claimed
        }
        if (sqlNormalized.includes('SELECT COALESCE(gems, 0)::int AS gems')) {
          return Promise.resolve({ rows: [{ gems: 14, ts: 300 }] }); // Updated stats
        }
        return Promise.resolve({ rows: [] });
      });

      const claimResult = await claimQuestReward('test-user-id', 'ai_quest_test_1');
      expect(claimResult.gemsGranted).toBeGreaterThanOrEqual(4);
      expect(claimResult.xpGranted).toBeGreaterThanOrEqual(200);
      expect(claimResult.dopamineMessage).toBeDefined();
      expect(claimResult.dopamineMessage.length).toBeGreaterThan(0);
    });
  });

  describe('Autonomous Administration & Auto-Moderation', () => {
    it('should archive questions with 3 or more reports and resolve them', async () => {
      const mockQuery = query as any;

      mockQuery.mockImplementation((sql: string, params?: any[]) => {
        const sqlNormalized = sql.replace(/\s+/g, ' ').trim();
        if (sqlNormalized.includes('question_reports') && sqlNormalized.includes('GROUP BY')) {
          return Promise.resolve({ rows: [{ question_id: 'bad-question-id' }] });
        }
        if (sqlNormalized.includes('UPDATE questions SET is_active = false')) {
          return Promise.resolve({ rows: [{ category_id: 'cat-1' }] });
        }
        if (sqlNormalized.includes('SELECT COUNT(*)::int FROM questions') || sqlNormalized.includes('COUNT(*) FROM questions')) {
          return Promise.resolve({ rows: [{ c: 10 }] });
        }
        if (sqlNormalized.includes('SELECT qs.category_id, c.name')) {
          return Promise.resolve({ rows: [{ category_id: 'cat-1', name: 'Physics' }] });
        }
        if (sqlNormalized.includes('SELECT') && sqlNormalized.includes('categories')) {
          return Promise.resolve({ rows: [{ name: 'Physics' }] });
        }
        if (sqlNormalized.includes('app_remote_config')) {
          return Promise.resolve({ rows: [{ razorpay_enabled: false }] });
        }
        return Promise.resolve({ rows: [] });
      });

      const result = await adminService.autonomousSync();
      expect(result.success).toBe(true);
      expect(result.archivedQuestions).toContain('bad-question-id');
      expect(result.trendingCategoryName).toBe('Physics');
      expect(result.updatedBanner).toBe(true);
    });
  });
});
