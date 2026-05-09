import { query } from '../../config/database';
import { HttpError } from '../../utils/httpError';
import { leaderboardService } from '../leaderboard/leaderboard.service';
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

const BY_ID = new Map(QUEST_DEFINITIONS.map((q) => [q.id, q]));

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

export async function getQuestsOverview(userId: string): Promise<QuestsOverviewDto> {
  const ctx = await loadPeriodContext();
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

  const quests: QuestProgressDto[] = QUEST_DEFINITIONS.map((def) => {
    const pk = periodKeyFor(def, ctx);
    const current = currentForQuest(def, metrics);
    const completed = current >= def.target;
    const claimed = isClaimed(claims, def.id, pk);
    return {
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
    };
  });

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
): Promise<{ gemsGranted: number; xpGranted: number; newGems: number; newTotalScore: number }> {
  const def = BY_ID.get(questId);
  if (!def) {
    throw new HttpError(404, 'Unknown quest');
  }

  const ctx = await loadPeriodContext();
  const pk = periodKeyFor(def, ctx);

  const metrics = await (async () => {
    const [quizzesToday, dailyChallengeToday, streak, quizzesWeek, battleWinsWeek, practiceWeek] =
      await Promise.all([
        countQuizzesTodayUtc(userId),
        countDailyChallengeTodayUtc(userId),
        userStreak(userId),
        countQuizzesThisWeekUtc(userId),
        battleWinsThisWeek(userId),
        countPracticeReviewsThisWeekUtc(userId),
      ]);
    return { quizzesToday, dailyChallengeToday, streak, quizzesWeek, battleWinsWeek, practiceWeek };
  })();

  const current = currentForQuest(def, metrics);
  if (current < def.target) {
    throw new HttpError(409, 'Quest is not complete yet');
  }

  const claims = await loadClaims(userId, ctx.pkDay, ctx.pkWeek);
  if (isClaimed(claims, def.id, pk)) {
    throw new HttpError(409, 'Reward already claimed');
  }

  const xp = def.rewardXp;
  const gems = def.rewardGems;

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

  return {
    gemsGranted: gems,
    xpGranted: xp,
    newGems: ur.gems,
    newTotalScore: ur.ts,
  };
}
