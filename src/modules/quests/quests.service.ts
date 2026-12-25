import { GoogleGenerativeAI } from '@google/generative-ai';
import { query } from '../../config/database';
import { config } from '../../config/env';
import { redisClient } from '../../config/redis';
import { logger } from '../../config/logger';
import { HttpError } from '../../utils/httpError';
import { leaderboardService } from '../leaderboard/leaderboard.service';
import { quizService } from '../quiz/quiz.service';
import { geminiService } from '../ai/gemini.service';
import type { QuestDefinition, QuestProgressDto, QuestsOverviewDto } from './quests.types';

export const QUEST_DEFINITIONS: QuestDefinition[] = [
  {
    id: 'daily_three_quizzes',
    tab: 'daily',
    iconEmoji: '🧠',
    difficulty: 'medium',
    title: 'Quiz marathon',
    description: 'Complete 3 quizzes today (practice review sessions do not count).',
    target: 3,
    rewardXp: 300,
    rewardGems: 5,
  },
  {
    id: 'daily_challenge_once',
    tab: 'daily',
    iconEmoji: '⚡',
    difficulty: 'easy',
    title: 'Daily spotlight',
    description: "Finish today's daily challenge once.",
    target: 1,
    rewardXp: 150,
    rewardGems: 3,
  },
  {
    id: 'weekly_streak_7',
    tab: 'weekly',
    iconEmoji: '🔥',
    difficulty: 'easy',
    title: 'Streak legend',
    description: 'Reach a 7-day play streak (progress shows your current streak, capped at 7).',
    target: 7,
    rewardXp: 200,
    rewardGems: 8,
  },
  {
    id: 'weekly_ten_quizzes',
    tab: 'weekly',
    iconEmoji: '👑',
    difficulty: 'hard',
    title: 'Heavy lifter',
    description: 'Complete 10 quizzes this ISO week (Mon–Sun, UTC).',
    target: 10,
    rewardXp: 1000,
    rewardGems: 15,
  },
  {
    id: 'weekly_three_battle_wins',
    tab: 'weekly',
    iconEmoji: '⚔️',
    difficulty: 'hard',
    title: 'Arena crusher',
    description: 'Win 3 live battles this week.',
    target: 3,
    rewardXp: 500,
    rewardGems: 12,
  },
  {
    id: 'special_practice_mistakes',
    tab: 'special',
    iconEmoji: '🎯',
    difficulty: 'medium',
    title: 'Mistake hunter',
    description: 'Complete 2 “practice mistakes” review runs this week.',
    target: 2,
    rewardXp: 400,
    rewardGems: 10,
  },
];

interface PeriodContext {
  pkDay: string;
  pkWeek: string;
  dayEndIso: string;
  weekEndIso: string;
}

async function loadPeriodContext(): Promise<PeriodContext> {
  const r = await query(`
    SELECT
      'day:' || to_char((timezone('utc', now()))::date, 'YYYY-MM-DD') AS pk_day,
      'week:' || to_char(date_trunc('week', timezone('utc', now())::timestamp)::date, 'YYYY-MM-DD') AS pk_week
  `);
  const row = r.rows[0] as { pk_day: string; pk_week: string };
  const now = new Date();
  const utcY = now.getUTCFullYear();
  const utcM = now.getUTCMonth();
  const utcD = now.getUTCDate();
  const dayEnd = Date.UTC(utcY, utcM, utcD, 23, 59, 59, 999);
  const dayFromMon = (now.getUTCDay() + 6) % 7;
  const monMid = Date.UTC(utcY, utcM, utcD - dayFromMon, 0, 0, 0, 0);
  const weekEnd = monMid + 7 * 24 * 3600 * 1000 - 1;
  return {
    pkDay: row.pk_day,
    pkWeek: row.pk_week,
    dayEndIso: new Date(dayEnd).toISOString(),
    weekEndIso: new Date(weekEnd).toISOString(),
  };
}

function periodKeyFor(def: QuestDefinition, ctx: PeriodContext): string {
  return def.tab === 'daily' ? ctx.pkDay : ctx.pkWeek;
}

function expiresAtFor(def: QuestDefinition, ctx: PeriodContext): string {
  return def.tab === 'daily' ? ctx.dayEndIso : ctx.weekEndIso;
}

async function countQuizzesTodayUtc(userId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM quiz_sessions
    WHERE user_id = $1
      AND COALESCE(is_practice_review, false) = false
      AND (timezone('utc', completed_at::timestamp))::date = (timezone('utc', now()))::date
    `,
    [userId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function countDailyChallengeTodayUtc(userId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM quiz_sessions
    WHERE user_id = $1
      AND is_daily_challenge = true
      AND (timezone('utc', completed_at::timestamp))::date = (timezone('utc', now()))::date
    `,
    [userId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function userStreak(userId: string): Promise<number> {
  const r = await query(`SELECT COALESCE(current_streak, 0)::int AS s FROM users WHERE id = $1`, [userId]);
  if (r.rows.length === 0) {
    return 0;
  }
  return (r.rows[0] as { s: number }).s;
}

async function countQuizzesThisWeekUtc(userId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM quiz_sessions
    WHERE user_id = $1
      AND COALESCE(is_practice_review, false) = false
      AND completed_at >= date_trunc('week', timezone('utc', now())::timestamp)
    `,
    [userId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function battleWinsThisWeek(userId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM live_battle_sessions
    WHERE winner_user_id = $1
      AND created_at >= date_trunc('week', timezone('utc', now())::timestamp)
    `,
    [userId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function countPracticeReviewsThisWeekUtc(userId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM quiz_sessions
    WHERE user_id = $1
      AND COALESCE(is_practice_review, false) = true
      AND completed_at >= date_trunc('week', timezone('utc', now())::timestamp)
    `,
    [userId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function countCategoryQuizzesTodayUtc(userId: string, categoryId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM quiz_sessions
    WHERE user_id = $1
      AND category_id = $2
      AND COALESCE(is_practice_review, false) = false
      AND (timezone('utc', completed_at::timestamp))::date = (timezone('utc', now()))::date
    `,
    [userId, categoryId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function countBattleWinsTodayUtc(userId: string): Promise<number> {
  const r = await query(
    `
    SELECT COUNT(*)::int AS c FROM live_battle_sessions
    WHERE winner_user_id = $1
      AND (timezone('utc', created_at::timestamp))::date = (timezone('utc', now()))::date
    `,
    [userId]
  );
  return (r.rows[0] as { c: number }).c;
}

async function loadClaims(userId: string, pkDay: string, pkWeek: string): Promise<Set<string>> {
  const r = await query(
    `SELECT quest_id, period_key FROM user_quest_claims
     WHERE user_id = $1 AND period_key IN ($2, $3)`,
    [userId, pkDay, pkWeek]
  );
  const set = new Set<string>();
  for (const row of r.rows as { quest_id: string; period_key: string }[]) {
    set.add(`${row.quest_id}::${row.period_key}`);
  }
  return set;
}

function isClaimed(claims: Set<string>, questId: string, pk: string): boolean {
  return claims.has(`${questId}::${pk}`);
}

async function loadSummary30d(userId: string): Promise<{ c: number; xp: number; gems: number }> {
  const r = await query(
    `
    SELECT
      COUNT(*)::int AS c,
      COALESCE(SUM(xp_granted), 0)::int AS xp,
      COALESCE(SUM(gems_granted), 0)::int AS gems
    FROM user_quest_claims
    WHERE user_id = $1
      AND claimed_at >= (timezone('utc', now()) - interval '30 days')
    `,
    [userId]
  );
  const row = r.rows[0] as { c: number; xp: number; gems: number };
  return { c: row.c, xp: row.xp, gems: row.gems };
}

function currentForQuest(
  def: QuestDefinition,
  metrics: {
    quizzesToday: number;
    dailyChallengeToday: number;
    streak: number;
    quizzesWeek: number;
    battleWinsWeek: number;
    practiceWeek: number;
  }
): number {
  switch (def.id) {
    case 'daily_three_quizzes':
      return metrics.quizzesToday;
    case 'daily_challenge_once':
      return metrics.dailyChallengeToday;
    case 'weekly_streak_7':
      return Math.min(metrics.streak, def.target);
    case 'weekly_ten_quizzes':
      return metrics.quizzesWeek;
    case 'weekly_three_battle_wins':
      return metrics.battleWinsWeek;
    case 'special_practice_mistakes':
      return metrics.practiceWeek;
    default:
      return 0;
  }
}

async function getDynamicQuestProgress(
  userId: string,
  metric: string,
  categoryId?: string
): Promise<number> {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  switch (metric) {
    case 'category_quiz':
      if (!categoryId || !uuidRegex.test(categoryId)) return 0;
      return countCategoryQuizzesTodayUtc(userId, categoryId);
    case 'battle_win':
      return countBattleWinsTodayUtc(userId);
    case 'daily_challenge':
      return countDailyChallengeTodayUtc(userId);
    case 'any_quiz':
      return countQuizzesTodayUtc(userId);
    default:
      return 0;
  }
}

async function ensureAiQuestsCached(
  userId: string,
  targetExam: string,
  _userName: string
): Promise<QuestDefinition[]> {
  const cacheKey = `user:quests:${userId}`;
  const cached = await redisClient.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as QuestDefinition[];
    } catch {
      // ignore parse error
    }
  }

  // Generate dynamic quests
  let statsText = '';
  try {
    const stats = await quizService.getCategoryStats(userId);
    if (stats && stats.categories && stats.categories.length > 0) {
      statsText = stats.categories
        .slice(0, 3)
        .map((c) => `- ${c.categoryName} (ID: ${c.categoryId}): accuracy ${c.accuracy}%, played ${c.sessionsPlayed} sessions`)
        .join('\n');
    }
  } catch (err) {
    logger.warn(`Failed to fetch category stats for AI quest gen: ${err}`);
  }

  if (!statsText) {
    try {
      const cats = await query(`SELECT id, name FROM categories WHERE is_active = true LIMIT 3`);
      statsText = cats.rows.map((c: any) => `- ${c.name} (ID: ${c.id}): new category`).join('\n');
    } catch (err) {
      logger.warn(`Failed to fetch categories for fallback AI quest gen: ${err}`);
    }
  }

  let quests: QuestDefinition[] = [];

  const apiKey = await geminiService.getApiKey();
  if (apiKey) {
    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL || 'gemini-2.5-flash' });
      
      const prompt = `You are the AI App Manager for NebulaQuiz AI, a gamified exam prep quiz app for Indian students.
The user is preparing for target exam: "${targetExam}".
Their current weak subjects are:
${statsText}

Generate exactly 2 personalized DAILY study quests for this user.
The quests can be:
- "category_quiz": Complete a quiz in a specific category. The description should name the category, and categoryId must match the ID of the category.
- "battle_win": Win a live 1v1 battle today.
- "daily_challenge": Finish today's daily challenge.
- "any_quiz": Complete any quiz.

Format each quest with:
- "id": a string starting with "ai_quest_" followed by a unique string.
- "tab": "daily"
- "iconEmoji": a relevant emoji.
- "difficulty": "easy", "medium", or "hard".
- "title": A highly engaging, short title in Hinglish or English (e.g. "Biology Powerup 🧪" or "Concept Builder").
- "description": A motivating Hinglish or English description (e.g. "Solve 1 quiz in Physics to improve your score!").
- "target": a number (usually 1 or 2).
- "rewardXp": a number between 100 and 300.
- "rewardGems": a number between 2 and 6.
- "condition": {
    "metric": "category_quiz" | "battle_win" | "daily_challenge" | "any_quiz",
    "categoryId": string (the category ID, required if metric is category_quiz)
  }

Return ONLY a valid JSON array of these 2 objects, no extra text, no markdown.`;

      const response = await model.generateContent(prompt);
      let responseText = response.response.text().trim();
      
      if (responseText.startsWith('```')) {
        responseText = responseText.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '');
      }
      
      const parsed = JSON.parse(responseText);
      if (Array.isArray(parsed)) {
        const validatedQuests: QuestDefinition[] = [];
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        for (const q of parsed) {
          if (!q || typeof q !== 'object') continue;
          if (typeof q.id !== 'string' || !q.id.startsWith('ai_quest_')) continue;
          if (q.tab !== 'daily') continue;
          if (typeof q.title !== 'string' || typeof q.description !== 'string') continue;
          if (typeof q.target !== 'number' || q.target <= 0) continue;
          
          if (q.condition && typeof q.condition === 'object') {
            const metric = q.condition.metric;
            if (!['category_quiz', 'battle_win', 'daily_challenge', 'any_quiz'].includes(metric)) {
              continue;
            }
            if (metric === 'category_quiz') {
              const catId = q.condition.categoryId;
              if (typeof catId !== 'string' || !uuidRegex.test(catId)) {
                logger.warn(`AI generated invalid category UUID: ${catId}`);
                continue;
              }
            }
          } else {
            continue;
          }
          
          validatedQuests.push(q as QuestDefinition);
        }
        
        if (validatedQuests.length === 2) {
          quests = validatedQuests;
        } else {
          logger.warn(`AI quest validation failed: expected 2 valid quests, got ${validatedQuests.length}`);
        }
      }
    } catch (err) {
      logger.error(`Gemini AI quest generation failed, using fallback: ${err}`);
    }
  }

  if (quests.length === 0) {
    quests = [
      {
        id: 'ai_quest_fallback_1',
        tab: 'daily',
        iconEmoji: '🔥',
        difficulty: 'easy',
        title: 'Daily Spotlight',
        description: "Complete today's daily challenge to keep the streak going!",
        target: 1,
        rewardXp: 150,
        rewardGems: 3,
        condition: { metric: 'daily_challenge' }
      },
      {
        id: 'ai_quest_fallback_2',
        tab: 'daily',
        iconEmoji: '⚔️',
        difficulty: 'medium',
        title: 'Battle Practice',
        description: 'Win a live 1v1 battle arena quiz today!',
        target: 1,
        rewardXp: 200,
        rewardGems: 4,
        condition: { metric: 'battle_win' }
      }
    ];
  }

  // Cache in Redis until end of day
  try {
    const ctx = await loadPeriodContext();
    const dayEndMs = new Date(ctx.dayEndIso).getTime();
    const nowMs = Date.now();
    const ttlSeconds = Math.max(60, Math.round((dayEndMs - nowMs) / 1000));
    await redisClient.set(cacheKey, JSON.stringify(quests), { EX: ttlSeconds });
  } catch (err) {
    logger.warn(`Failed to cache AI quests in Redis: ${err}`);
  }

  return quests;
}

export async function getQuestsOverview(userId: string): Promise<QuestsOverviewDto> {
  const userRes = await query(`SELECT name, target_exam FROM users WHERE id = $1`, [userId]);
  const userRow = userRes.rows[0] as { name: string; target_exam: string | null } | undefined;
  const userName = userRow?.name || 'Player';
  const targetExam = userRow?.target_exam || 'general';

  const [aiQuests, ctx] = await Promise.all([
    ensureAiQuestsCached(userId, targetExam, userName),
    loadPeriodContext()
  ]);

  const [
    quizzesToday,
    dailyChallengeToday,
    streak,
    quizzesWeek,
    battleWinsWeek,
    practiceWeek,
    claims,
    s30,
  ] = await Promise.all([
    countQuizzesTodayUtc(userId),
    countDailyChallengeTodayUtc(userId),
    userStreak(userId),
    countQuizzesThisWeekUtc(userId),
    battleWinsThisWeek(userId),
    countPracticeReviewsThisWeekUtc(userId),
    loadClaims(userId, ctx.pkDay, ctx.pkWeek),
    loadSummary30d(userId),
  ]);

  const metrics = {
    quizzesToday,
    dailyChallengeToday,
    streak,
    quizzesWeek,
    battleWinsWeek,
    practiceWeek,
  };

  const allDefinitions = [...QUEST_DEFINITIONS, ...aiQuests];

  const quests: QuestProgressDto[] = [];
  
  for (const def of allDefinitions) {
    const pk = periodKeyFor(def, ctx);
    
    let current = 0;
    if (def.condition) {
      current = await getDynamicQuestProgress(userId, def.condition.metric, def.condition.categoryId);
    } else {
      current = currentForQuest(def, metrics);
    }

    const completed = current >= def.target;
    const claimed = isClaimed(claims, def.id, pk);
    quests.push({
      id: def.id,
      tab: def.tab,
      iconEmoji: def.iconEmoji,
      difficulty: def.difficulty,
      title: def.title,
      description: def.description,
      target: def.target,
      current: Math.min(current, def.target),
      rewardXp: def.rewardXp,
      rewardGems: def.rewardGems,
      expiresAt: expiresAtFor(def, ctx),
      completed,
      claimable: completed && !claimed,
      claimed,
    });
  }

  const dailyQuests = quests.filter((q) => q.tab === 'daily');
  const dailyDone = dailyQuests.filter((q) => q.completed).length;
  const dailyTotal = dailyQuests.length;
  const activeIncomplete = quests.filter((q) => !q.claimed && !q.completed).length;

  return {
    quests,
    summary: {
      dailyDone,
      dailyTotal,
      completedLast30Days: s30.c,
      xpEarnedLast30Days: s30.xp,
      activeIncomplete,
      gemsEarnedLast30Days: s30.gems,
    },
  };
}

export async function claimQuestReward(
  userId: string,
  questId: string
): Promise<{ gemsGranted: number; xpGranted: number; newGems: number; newTotalScore: number; dopamineMessage: string }> {
  
  const userRes = await query(`SELECT name, target_exam, gems, total_score FROM users WHERE id = $1`, [userId]);
  if (userRes.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const userRow = userRes.rows[0] as { name: string; target_exam: string | null; gems: number; total_score: number };
  const userName = userRow.name;
  const targetExam = userRow.target_exam || 'general';
  const isIndian = ['neet', 'jee', 'ssc', 'upsc', 'placement'].includes(targetExam.toLowerCase());

  let def: QuestDefinition | undefined;
  if (questId.startsWith('ai_quest_')) {
    const aiQuests = await ensureAiQuestsCached(userId, targetExam, userName);
    def = aiQuests.find((q) => q.id === questId);
  } else {
    def = QUEST_DEFINITIONS.find((q) => q.id === questId);
  }

  if (!def) {
    throw new HttpError(404, 'Unknown quest');
  }

  const ctx = await loadPeriodContext();
  const pk = periodKeyFor(def, ctx);

  let current = 0;
  if (def.condition) {
    current = await getDynamicQuestProgress(userId, def.condition.metric, def.condition.categoryId);
  } else {
    const [quizzesToday, dailyChallengeToday, streak, quizzesWeek, battleWinsWeek, practiceWeek] =
      await Promise.all([
        countQuizzesTodayUtc(userId),
        countDailyChallengeTodayUtc(userId),
        userStreak(userId),
        countQuizzesThisWeekUtc(userId),
        battleWinsThisWeek(userId),
        countPracticeReviewsThisWeekUtc(userId),
      ]);
    const metrics = { quizzesToday, dailyChallengeToday, streak, quizzesWeek, battleWinsWeek, practiceWeek };
    current = currentForQuest(def, metrics);
  }

  if (current < def.target) {
    throw new HttpError(409, 'Quest is not complete yet');
  }

  const claims = await loadClaims(userId, ctx.pkDay, ctx.pkWeek);
  if (isClaimed(claims, def.id, pk)) {
    throw new HttpError(409, 'Reward already claimed');
  }

  // Dopamine lucky multipliers
  const roll = Math.random();
  let gemsMultiplier = 1;
  let xpMultiplier = 1;
  let critLabel = '';

  if (roll < 0.05) {
    xpMultiplier = 3;
    critLabel = 'triple_xp';
  } else if (roll < 0.15) {
    gemsMultiplier = 2;
    critLabel = 'double_gems';
  }

  const xp = def.rewardXp * xpMultiplier;
  const gems = def.rewardGems * gemsMultiplier;

  try {
    await query(
      `INSERT INTO user_quest_claims (user_id, quest_id, period_key, gems_granted, xp_granted)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, def.id, pk, gems, xp]
    );
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes('unique') || msg.includes('duplicate')) {
      throw new HttpError(409, 'Reward already claimed');
    }
    throw e;
  }

  await query(
    `
    UPDATE users SET
      gems = gems + $2,
      total_score = total_score + $3,
      updated_at = NOW()
    WHERE id = $1`,
    [userId, gems, xp]
  );
  await leaderboardService.addBonusScore(userId, xp);

  const u = await query(
    `SELECT COALESCE(gems, 0)::int AS gems, COALESCE(total_score, 0)::int AS ts FROM users WHERE id = $1`,
    [userId]
  );
  const ur = u.rows[0] as { gems: number; ts: number };

  // Generate dynamic dopamine congrats message
  let dopamineMessage = '';
  const apiKey = await geminiService.getApiKey();
  if (apiKey) {
    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL || 'gemini-2.5-flash' });
      
      const prompt = `You are a motivating study coach for NebulaQuiz AI app.
The user "${userName}" has just completed the quest: "${def.title}".
Their reward was: ${xp} XP and ${gems} Gems.
${gemsMultiplier > 1 ? `They got a DOUBLE GEMS CRITICAL HIT!` : ''}
${xpMultiplier > 1 ? `They got a TRIPLE XP CRITICAL HIT!` : ''}
Target Exam: ${targetExam}

Generate a short (1-2 sentences), highly exciting congratulations message to release dopamine.
${isIndian ? `Use Hinglish (Hindi written in Latin script) or simple English with local exam context. Use emojis like 🔥, 🚀, 👑.` : `Use standard, highly motivational English. Use emojis.`}
Return ONLY the message, no extra text, no markdown.`;

      const response = await model.generateContent(prompt);
      dopamineMessage = response.response.text().trim();
      if (dopamineMessage.startsWith('```')) {
        dopamineMessage = dopamineMessage.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '');
      }
    } catch (err) {
      logger.error(`Failed to generate dopamine message with Gemini: ${err}`);
    }
  }

  if (!dopamineMessage) {
    if (isIndian) {
      if (critLabel === 'double_gems') {
        dopamineMessage = `Arre wah, ${userName}! 😱 You got a DOUBLE GEMS CRITICAL HIT on ${def.title}! Keep grinding, ${targetExam.toUpperCase()} is calling! 🔥`;
      } else if (critLabel === 'triple_xp') {
        dopamineMessage = `Gazab performance, ${userName}! 🚀 You got a TRIPLE XP CRITICAL HIT on ${def.title}! Lead the leaderboard today! 👑`;
      } else {
        dopamineMessage = `Shabash, ${userName}! 👏 You completed ${def.title}! Keep this momentum up! 🔥`;
      }
    } else {
      if (critLabel === 'double_gems') {
        dopamineMessage = `Incredible job, ${userName}! 💎 You unlocked a DOUBLE GEMS CRITICAL HIT on ${def.title}! Keep it up! ⚡`;
      } else if (critLabel === 'triple_xp') {
        dopamineMessage = `Superb! 🚀 You unlocked a TRIPLE XP CRITICAL HIT on ${def.title}! Your rank is soaring! 👑`;
      } else {
        dopamineMessage = `Well done, ${userName}! 🎉 You completed ${def.title}! Keep up the great work! 👍`;
      }
    }
  }

  return {
    gemsGranted: gems,
    xpGranted: xp,
    newGems: ur.gems,
    newTotalScore: ur.ts,
    dopamineMessage,
  };
}
