import { query } from '../../config/database';
import { logger } from '../../config/logger';
import { HttpError } from '../../utils/httpError';
import { geminiService } from '../ai/gemini.service';
import { remoteConfigService } from '../config/remote-config.service';

export async function trackAction(userId: string, action: string) {
  const validActions = ['open_plans_page', 'click_founding_member', 'click_gem_shop'];
  if (!validActions.includes(action)) {
    throw new HttpError(400, 'Invalid monetization action');
  }

  let pointsToAdd = 0;
  if (action === 'open_plans_page') pointsToAdd = 15;
  else if (action === 'click_founding_member') pointsToAdd = 25;
  else if (action === 'click_gem_shop') pointsToAdd = 10;

  const selectRes = await query<{ purchase_intent_score: number; premium_click_count: number }>(
    `SELECT purchase_intent_score, premium_click_count FROM users WHERE id = $1`,
    [userId]
  );
  if (selectRes.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const currentScore = selectRes.rows[0]!.purchase_intent_score;
  const currentClicks = selectRes.rows[0]!.premium_click_count;

  const newScore = Math.min(100, currentScore + pointsToAdd);
  const newClicks = currentClicks + 1;

  await query(
    `UPDATE users 
     SET purchase_intent_score = $2, premium_click_count = $3, updated_at = NOW() 
     WHERE id = $1`,
    [userId, newScore, newClicks]
  );

  return {
    purchaseIntentScore: newScore,
    premiumClickCount: newClicks,
  };
}

export async function getNudge(userId: string) {
  const userRes = await query<{
    name: string;
    is_premium: boolean;
    target_exam: string;
    current_streak: number;
    last_played_at: Date | null;
    purchase_intent_score: number;
    last_nudge_at: Date | null;
    created_at: Date;
  }>(
    `SELECT name, is_premium, target_exam, current_streak, last_played_at, purchase_intent_score, last_nudge_at, created_at 
     FROM users WHERE id = $1`,
    [userId]
  );
  if (userRes.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const user = userRes.rows[0]!;

  if (user.is_premium) {
    return { action: 'none' };
  }

  // Start of day in IST (represented as UTC timestamp for querying the DB)
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const istOffset = 5.5;
  const istStartOfDay = new Date(utc + 3600000 * istOffset);
  istStartOfDay.setHours(0, 0, 0, 0);
  const utcStartOfDay = new Date(istStartOfDay.getTime() - 3600000 * istOffset);

  const istTime = new Date(utc + 3600000 * istOffset);
  const istDateString = istTime.toISOString().split('T')[0];

  // Fetch today's purchased extra limits
  const extraLimitsRes = await query<{ extra_questions: number; extra_battles: number }>(
    `SELECT extra_questions, extra_battles 
     FROM user_daily_purchased_limits 
     WHERE user_id = $1 AND date = $2`,
    [userId, istDateString]
  );
  const extraQuestions = Number(extraLimitsRes.rows[0]?.extra_questions || 0);
  const extraBattles = Number(extraLimitsRes.rows[0]?.extra_battles || 0);

  const allowedQuestions = 20 + extraQuestions;
  const allowedBattles = 2 + extraBattles;

  // Check today's questions limit
  const todayQuestionsRes = await query<{ sum: string | null }>(
    `SELECT SUM(total_questions) as sum 
     FROM quiz_sessions 
     WHERE user_id = $1 AND completed_at >= $2`,
    [userId, utcStartOfDay]
  );
  const questionsPlayedToday = parseInt(todayQuestionsRes.rows[0]?.sum || '0', 10);
  if (questionsPlayedToday >= allowedQuestions) {
    return { 
      action: 'trigger_limit_block', 
      limitType: 'questions',
      message: 'Aapne aaj ki 20 questions ki limit poori kar li hai! Premium lein aur unlimited tests dein.' 
    };
  }

  // Check today's battles limit
  const todayBattlesRes = await query<{ count: string }>(
    `SELECT COUNT(*) as count 
     FROM live_battle_sessions 
     WHERE (player_a_id = $1 OR player_b_id = $1) AND created_at >= $2`,
    [userId, utcStartOfDay]
  );
  const battlesPlayedToday = parseInt(todayBattlesRes.rows[0]?.count || '0', 10);
  if (battlesPlayedToday >= allowedBattles) {
    return { 
      action: 'trigger_limit_block', 
      limitType: 'battles',
      message: 'Aapne aaj ki 2 live battles ki limit poori kar li hai! Premium ke saath unlimited battles khelein.' 
    };
  }

  // Calculate IST (UTC+5:30) for Streak Savior
  const istHour = istTime.getHours();

  let playedToday = false;
  if (user.last_played_at) {
    const lastPlayedDate = new Date(user.last_played_at);
    const lastPlayedIst = new Date(lastPlayedDate.getTime() + 3600000 * istOffset);
    playedToday = 
      lastPlayedIst.getUTCDate() === istTime.getUTCDate() &&
      lastPlayedIst.getUTCMonth() === istTime.getUTCMonth() &&
      lastPlayedIst.getUTCFullYear() === istTime.getUTCFullYear();
  }

  if (user.current_streak > 0 && !playedToday && istHour >= 20) {
    return {
      action: 'trigger_streak_savior',
      title: 'Save your streak! 🔥',
      message: `Aapka ${user.current_streak}-days ka streak reset hone wala hai! Turant ek quiz solve karein ya streak shield ka use karein.`
    };
  }

  // Personalized AI Nudge (triggers if intent score >= 50 and last nudge was > 24 hours ago)
  const lastNudgeMs = user.last_nudge_at ? new Date(user.last_nudge_at).getTime() : 0;
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;

  if (user.purchase_intent_score >= 50 && lastNudgeMs < oneDayAgo) {
    const weakSubjectRes = await query<{ name: string }>(
      `SELECT c.name 
       FROM user_question_mistakes uqm 
       JOIN categories c ON uqm.category_id = c.id 
       WHERE uqm.user_id = $1 
       GROUP BY c.name 
       ORDER BY SUM(uqm.wrong_count) DESC 
       LIMIT 1`,
      [userId]
    );
    const weakSubject = weakSubjectRes.rows[0]?.name || null;

    const isStreakAtRisk = user.current_streak > 0 && !playedToday && istHour >= 20;
    
    try {
      const aiMessage = await geminiService.generateNudgeMessage(
        user.name,
        user.target_exam,
        weakSubject,
        user.current_streak,
        isStreakAtRisk
      );

      await query(
        `UPDATE users SET last_nudge_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [userId]
      );

      return {
        action: 'show_personalized_nudge',
        message: aiMessage,
      };
    } catch (err) {
      logger.warn(`AI nudge message generation failed: ${err}`);
    }
  }

  // Fallback to Ads for Standard Free User (Grace period: No ads for first 3 days, start showing from Day 4)
  const createdDate = new Date(user.created_at);
  const diffMs = Date.now() - createdDate.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);

  if (diffDays < 3) {
    return { action: 'none' };
  }

  const remoteConfig = await remoteConfigService.getRow();
  return {
    action: 'trigger_ads',
    adConfig: {
      adsEnabled: remoteConfig.ads_enabled,
      bannerAdsEnabled: remoteConfig.banner_ads_enabled,
      interstitialAdsEnabled: remoteConfig.interstitial_ads_enabled,
      rewardedAdsEnabled: remoteConfig.rewarded_ads_enabled,
      bannerUnitId: remoteConfig.admob_banner_unit_id,
      interstitialUnitId: remoteConfig.admob_interstitial_unit_id,
      rewardedUnitId: remoteConfig.admob_rewarded_unit_id,
    }
  };
}

export async function checkQuestionsLimit(userId: string): Promise<{ blocked: boolean; played: number; allowed: number }> {
  const userRes = await query<{ is_premium: boolean }>(
    `SELECT is_premium FROM users WHERE id = $1`,
    [userId]
  );
  if (userRes.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const isPremium = Boolean(userRes.rows[0]!.is_premium);
  if (isPremium) {
    return { blocked: false, played: 0, allowed: Infinity };
  }

  // Calculate start of day in IST (represented as UTC timestamp)
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const istOffset = 5.5;
  const istStartOfDay = new Date(utc + 3600000 * istOffset);
  istStartOfDay.setHours(0, 0, 0, 0);
  const utcStartOfDay = new Date(istStartOfDay.getTime() - 3600000 * istOffset);

  const istTime = new Date(utc + 3600000 * istOffset);
  const istDateString = istTime.toISOString().split('T')[0];

  const extraLimitsRes = await query<{ extra_questions: number }>(
    `SELECT extra_questions 
     FROM user_daily_purchased_limits 
     WHERE user_id = $1 AND date = $2`,
    [userId, istDateString]
  );
  const extraQuestions = Number(extraLimitsRes.rows[0]?.extra_questions || 0);
  const allowedQuestions = 20 + extraQuestions;

  const todayQuestionsRes = await query<{ sum: string | null }>(
    `SELECT SUM(total_questions) as sum 
     FROM quiz_sessions 
     WHERE user_id = $1 AND completed_at >= $2`,
    [userId, utcStartOfDay]
  );
  const questionsPlayedToday = parseInt(todayQuestionsRes.rows[0]?.sum || '0', 10);

  return {
    blocked: questionsPlayedToday >= allowedQuestions,
    played: questionsPlayedToday,
    allowed: allowedQuestions,
  };
}

export async function checkBattlesLimit(userId: string): Promise<{ blocked: boolean; played: number; allowed: number }> {
  const userRes = await query<{ is_premium: boolean }>(
    `SELECT is_premium FROM users WHERE id = $1`,
    [userId]
  );
  if (userRes.rows.length === 0) {
    throw new HttpError(404, 'User not found');
  }
  const isPremium = Boolean(userRes.rows[0]!.is_premium);
  if (isPremium) {
    return { blocked: false, played: 0, allowed: Infinity };
  }

  // Calculate start of day in IST (represented as UTC timestamp)
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const istOffset = 5.5;
  const istStartOfDay = new Date(utc + 3600000 * istOffset);
  istStartOfDay.setHours(0, 0, 0, 0);
  const utcStartOfDay = new Date(istStartOfDay.getTime() - 3600000 * istOffset);

  const istTime = new Date(utc + 3600000 * istOffset);
  const istDateString = istTime.toISOString().split('T')[0];

  const extraLimitsRes = await query<{ extra_battles: number }>(
    `SELECT extra_battles 
     FROM user_daily_purchased_limits 
     WHERE user_id = $1 AND date = $2`,
    [userId, istDateString]
  );
  const extraBattles = Number(extraLimitsRes.rows[0]?.extra_battles || 0);
  const allowedBattles = 2 + extraBattles;

  const todayBattlesRes = await query<{ count: string }>(
    `SELECT COUNT(*) as count 
     FROM live_battle_sessions 
     WHERE (player_a_id = $1 OR player_b_id = $1) AND created_at >= $2`,
    [userId, utcStartOfDay]
  );
  const battlesPlayedToday = parseInt(todayBattlesRes.rows[0]?.count || '0', 10);

  return {
    blocked: battlesPlayedToday >= allowedBattles,
    played: battlesPlayedToday,
    allowed: allowedBattles,
  };
}

