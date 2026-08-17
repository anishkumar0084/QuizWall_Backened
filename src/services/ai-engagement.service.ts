import { GoogleGenerativeAI } from '@google/generative-ai';
import * as admin from 'firebase-admin';
import { query } from '../config/database';
import { config } from '../config/env';
import { logger } from '../config/logger';
import { quizService } from '../modules/quiz/quiz.service';
import { remoteConfigService } from '../modules/config/remote-config.service';
import { geminiService } from '../modules/ai/gemini.service';

interface UserNotificationTarget {
  id: string;
  name: string;
  current_streak: number;
  target_exam: string | null;
  token: string;
  platform: string;
}

export class AIEngagementService {
  private automationTimer: NodeJS.Timeout | null = null;
  private resetSchedulerTimer: NodeJS.Timeout | null = null;

  /** Initialize AI Automation Loop (e.g. run every 4 hours) and Gamification Reset Scheduler (every 10 minutes) */
  startAutomation(intervalHours = 4): void {
    if (this.automationTimer) {
      clearInterval(this.automationTimer);
    }
    if (this.resetSchedulerTimer) {
      clearInterval(this.resetSchedulerTimer);
    }
    
    logger.info(`AI Engagement Automation Service started. Interval: ${intervalHours} hours.`);
    
    // Run immediately on startup
    void this.runAutomationCycle();
    void this.runGamificationResets();

    this.automationTimer = setInterval(
      () => void this.runAutomationCycle(),
      intervalHours * 60 * 60 * 1000
    );

    this.resetSchedulerTimer = setInterval(
      () => void this.runGamificationResets(),
      10 * 60 * 1000 // 10 minutes
    );
  }

  stopAutomation(): void {
    if (this.automationTimer) {
      clearInterval(this.automationTimer);
      this.automationTimer = null;
    }
    if (this.resetSchedulerTimer) {
      clearInterval(this.resetSchedulerTimer);
      this.resetSchedulerTimer = null;
    }
    logger.info(`AI Engagement Automation and Reset Scheduler Service stopped.`);
  }

  async runAutomationCycle(): Promise<void> {
    logger.info('Starting AI Engagement Automation Cycle...');
    try {
      // 1. Warm Daily Challenge Cache
      await this.warmDailyChallenge();
      
      // 2. AI-Driven dynamic home banner updates
      await this.updateDynamicHomeBanner();

      // 3. AI-Driven targeted push notifications
      await this.sendAiPushNotifications();

      // 4. AI-Driven streak rescue warnings
      await this.rescueStreaks();

      // 5. AI-Driven autonomous administration sync
      await this.runAutonomousAdminSync();
      
      logger.info('AI Engagement Automation Cycle completed successfully.');
    } catch (err) {
      logger.error('Error in AI Engagement Automation Cycle:', err);
    }
  }

  private async runAutonomousAdminSync(): Promise<void> {
    try {
      logger.info('AI Automation: Running autonomous admin sync (auto-moderation & optimization)...');
      const { adminService } = await import('../modules/admin/admin.service');
      const result = await adminService.autonomousSync();
      logger.info('AI Automation: Autonomous admin sync completed successfully.', result);
    } catch (err) {
      logger.error('AI Automation: Failed to run autonomous admin sync:', err);
    }
  }

  private async warmDailyChallenge(): Promise<void> {
    try {
      logger.info('AI Automation: Warming daily challenge cache...');
      await quizService.warmDailyChallengeCache();
      logger.info('AI Automation: Daily challenge cache warmed.');
    } catch (err) {
      logger.error('AI Automation: Failed to warm daily challenge:', err);
    }
  }

  private async updateDynamicHomeBanner(): Promise<void> {
    const apiKey = await geminiService.getApiKey();
    if (!apiKey) {
      logger.warn('AI Automation: GEMINI_API_KEY is not configured. Skipping banner update.');
      return;
    }

    try {
      logger.info('AI Automation: Generating dynamic home banner with Gemini...');
      
      // Check if payments are configured
      const pmts = await remoteConfigService.getPaymentConfig();
      const hasPayments = pmts.razorpayEnabled && pmts.razorpayKeyId;
      
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL || 'gemini-2.5-flash' });
      
      let prompt = '';
      let targetRoute = '/home/daily-quiz';
      
      if (hasPayments) {
        prompt = `You are a copywriting expert for NebulaQuiz AI, a gamified exam prep quiz app for Indian students.
We have premium subscription plans enabled (via Razorpay). Premium unlock gives: Unlimited questions, Detailed AI explanations for wrong answers, 2x XP, and no ads.
Create a highly persuasive, urgent promotional banner to motivate students to upgrade to Premium/Pro.
Keep it highly engaging, using Hinglish (Hindi written in Latin script) or simple English. Use emojis.
Format your output ONLY as a JSON object with keys "title" (max 5 words) and "body" (max 15 words). Do not output markdown code blocks.`;
        targetRoute = '/home/subscription';
      } else {
        prompt = `You are a copywriting expert for NebulaQuiz AI, a gamified exam prep quiz app for Indian students.
Create a highly motivating study announcement or tips banner to encourage students to play today's Daily Quiz Challenge to keep their streak alive.
Keep it highly engaging, using Hinglish (Hindi written in Latin script) or simple English. Use emojis.
Format your output ONLY as a JSON object with keys "title" (max 5 words) and "body" (max 15 words). Do not output markdown code blocks.`;
        targetRoute = '/home/daily-quiz';
      }

      const response = await model.generateContent(prompt);
      const responseText = response.response.text().trim();
      
      let jsonText = responseText;
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '');
      }
      
      const result = JSON.parse(jsonText) as { title: string; body: string };
      if (result.title && result.body) {
        // Update DB app_remote_config
        await remoteConfigService.update({
          announcementEnabled: true,
          announcementTitle: result.title.trim(),
          announcementBody: result.body.trim(),
          announcementRoute: targetRoute,
        });
        logger.info(`AI Automation: Home banner updated successfully. Title: "${result.title.trim()}"`);
      }
    } catch (err) {
      logger.error('AI Automation: Failed to update dynamic home banner:', err);
    }
  }

  private async sendAiPushNotifications(): Promise<void> {
    const apiKey = await geminiService.getApiKey();
    if (!apiKey) {
      logger.warn('AI Automation: GEMINI_API_KEY is not configured. Skipping push notifications.');
      return;
    }
    
    if (admin.apps.length === 0) {
      logger.warn('AI Automation: Firebase Admin not initialized. Skipping push notifications.');
      return;
    }

    try {
      logger.info('AI Automation: Retrieving inactive users with FCM tokens...');
      
      // Select users who have FCM tokens and haven't played in last 12 hours (or at all)
      const res = await query<UserNotificationTarget>(
        `SELECT u.id, u.name, u.current_streak, u.target_exam, t.token, t.platform 
         FROM users u 
         JOIN user_fcm_tokens t ON u.id = t.user_id 
         WHERE (u.last_played_at IS NULL OR u.last_played_at < NOW() - INTERVAL '12 hours')
           AND NOT (
             u.role IN ('admin', 'test', 'tester')
             OR u.email ILIKE '%test%'
             OR u.email ILIKE '%example.com%'
             OR u.email = 'bot@nebulaquiz.com'
             OR u.name ILIKE '%test%'
             OR u.name ILIKE '%tester%'
             OR u.name ILIKE '%Load Player%'
           )
         LIMIT 5` // Limit to 5 users per cycle to prevent rate-limit / token fatigue
      );

      if (res.rows.length === 0) {
        logger.info('AI Automation: No inactive users with FCM tokens found.');
        return;
      }

      logger.info(`AI Automation: Generating personalized notifications for ${res.rows.length} users...`);
      
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL || 'gemini-2.5-flash' });
      const messaging = admin.messaging();

      for (const target of res.rows) {
        try {
          const exam = target.target_exam || 'competitive exams';
          const streak = target.current_streak;
          const isIndian = ['neet', 'jee', 'ssc', 'upsc', 'placement'].includes(exam.toLowerCase());
          
          let prompt = '';
          if (isIndian) {
            prompt = `You are a study motivator coach for Indian students preparing for competitive exams on NebulaQuiz AI app.
Generate a short, personal push notification to motivate the user to open the app and solve today's challenge.
User details:
- Name: ${target.name}
- Target Exam: ${exam}
- Current Streak: ${streak} days
Keep it highly engaging, friendly, using Hinglish (Hindi written in Latin script) or simple English. Use emojis.
Format your output ONLY as a JSON object with keys "title" (max 5 words) and "body" (max 15 words). Do not output markdown code blocks.`;
          } else {
            prompt = `You are a study motivator coach for general knowledge quiz enthusiasts on NebulaQuiz AI app.
Generate a short, personal push notification to motivate the user to open the app and solve today's quiz challenge.
User details:
- Name: ${target.name}
- Current Streak: ${streak} days
Keep it highly motivating, friendly, in standard English. Use emojis.
Format your output ONLY as a JSON object with keys "title" (max 5 words) and "body" (max 15 words). Do not output markdown code blocks.`;
          }

          const response = await model.generateContent(prompt);
          const responseText = response.response.text().trim();
          
          let jsonText = responseText;
          if (jsonText.startsWith('```')) {
            jsonText = jsonText.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '');
          }
          
          const result = JSON.parse(jsonText) as { title: string; body: string };
          
          if (result.title && blockBody(result.body)) {
            // Send FCM push notification
            await messaging.send({
              token: target.token,
              notification: {
                title: result.title.trim(),
                body: result.body.trim(),
              },
              data: {
                route: '/home/daily-quiz',
              },
              android: { priority: 'high' },
              apns: { payload: { aps: { sound: 'default' } } },
            });
            logger.info(`AI Automation: FCM sent to ${target.name}. Title: "${result.title.trim()}"`);
          }
        } catch (singleErr) {
          logger.error(`AI Automation: Failed to notify user ${target.name}:`, singleErr);
        }
      }
    } catch (err) {
      logger.error('AI Automation: Failed to run push notification loop:', err);
    }
  }

  private async rescueStreaks(): Promise<void> {
    const apiKey = await geminiService.getApiKey();
    if (!apiKey) {
      logger.warn('AI Automation: GEMINI_API_KEY is not configured. Skipping streak rescue.');
      return;
    }
    
    if (admin.apps.length === 0) {
      logger.warn('AI Automation: Firebase Admin not initialized. Skipping streak rescue.');
      return;
    }

    try {
      logger.info('AI Automation: Retrieving users whose streaks are in danger...');
      
      const res = await query<UserNotificationTarget>(
        `SELECT u.id, u.name, u.current_streak, u.target_exam, t.token, t.platform 
         FROM users u 
         JOIN user_fcm_tokens t ON u.id = t.user_id 
         WHERE u.current_streak >= 3
           AND (u.last_played_at IS NULL OR u.last_played_at < NOW() - INTERVAL '20 hours')
           AND NOT (
             u.role IN ('admin', 'test', 'tester')
             OR u.email ILIKE '%test%'
             OR u.email ILIKE '%example.com%'
             OR u.email = 'bot@nebulaquiz.com'
             OR u.name ILIKE '%test%'
             OR u.name ILIKE '%tester%'
             OR u.name ILIKE '%Load Player%'
           )
         LIMIT 5`
      );

      if (res.rows.length === 0) {
        logger.info('AI Automation: No users with endangered streaks found.');
        return;
      }

      logger.info(`AI Automation: Generating streak rescue notifications for ${res.rows.length} users...`);
      
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL || 'gemini-2.5-flash' });
      const messaging = admin.messaging();

      for (const target of res.rows) {
        try {
          const exam = target.target_exam || 'general';
          const streak = target.current_streak;
          const isIndian = ['neet', 'jee', 'ssc', 'upsc', 'placement'].includes(exam.toLowerCase());
          
          let prompt = '';
          if (isIndian) {
            prompt = `You are a motivating study coach for Indian students preparing for competitive exams on NebulaQuiz AI app.
Generate a short, urgent push notification to warn the user that their active streak is about to break, urging them to solve today's challenge.
User details:
- Name: ${target.name}
- Target Exam: ${exam}
- Current Streak: ${streak} days
Keep it highly engaging, friendly, using Hinglish (Hindi written in Latin script) or simple English. Use emojis like 😱, 🚨, 🛡️.
Format your output ONLY as a JSON object with keys "title" (max 5 words) and "body" (max 15 words). Do not output markdown code blocks.`;
          } else {
            prompt = `You are a motivating study coach for users on NebulaQuiz AI app.
Generate a short, urgent push notification to warn the user that their active streak is about to expire, urging them to complete today's quiz.
User details:
- Name: ${target.name}
- Current Streak: ${streak} days
Keep it highly motivating and professional in standard English. Use emojis like 😱, 🚨, 🛡️.
Format your output ONLY as a JSON object with keys "title" (max 5 words) and "body" (max 15 words). Do not output markdown code blocks.`;
          }

          const response = await model.generateContent(prompt);
          const responseText = response.response.text().trim();
          
          let jsonText = responseText;
          if (jsonText.startsWith('```')) {
            jsonText = jsonText.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '');
          }
          
          const result = JSON.parse(jsonText) as { title: string; body: string };
          
          if (result.title && blockBody(result.body)) {
            // Send FCM push notification
            await messaging.send({
              token: target.token,
              notification: {
                title: result.title.trim(),
                body: result.body.trim(),
              },
              data: {
                route: '/home/daily-quiz',
              },
              android: { priority: 'high' },
              apns: { payload: { aps: { sound: 'default' } } },
            });
            logger.info(`AI Automation: Streak rescue FCM sent to ${target.name}. Title: "${result.title.trim()}"`);
          }
        } catch (singleErr) {
          logger.error(`AI Automation: Failed to send streak rescue notify to user ${target.name}:`, singleErr);
        }
      }
    } catch (err) {
      logger.error('AI Automation: Failed to run streak rescue loop:', err);
    }
  }

  async runGamificationResets(): Promise<void> {
    logger.info('Gamification Scheduler: Checking daily and weekly resets...');
    try {
      const now = new Date();
      const currentIstDateStr = getISTDateString(now);
      const currentIstMondayStr = getISTMondayDateString(now);

      // 1. Process Daily Streak Reset
      await this.processDailyReset(currentIstDateStr);

      // 2. Process Weekly Leaderboard Reset & Rewards
      await this.processWeeklyReset(currentIstMondayStr);

    } catch (err) {
      logger.error('Gamification Scheduler: Error running resets:', err);
    }
  }

  private async processDailyReset(istDateStr: string): Promise<void> {
    try {
      // Check if daily reset has already run for this IST date
      const logRes = await query<{ last_period_key: string }>(
        `SELECT last_period_key FROM gamification_reset_logs WHERE id = 'daily_reset'`
      );
      
      if (logRes.rows.length > 0 && logRes.rows[0].last_period_key === istDateStr) {
        logger.info(`Gamification Scheduler: Daily reset already executed today (${istDateStr}). Skipping.`);
        return;
      }

      logger.info(`Gamification Scheduler: Running daily streak resets for ${istDateStr}...`);
      
      // Reset streaks to 0 for users who haven't played yesterday or today (in IST)
      const resetRes = await query(
        `UPDATE users 
         SET current_streak = 0, updated_at = NOW()
         WHERE current_streak > 0 
           AND (last_played_at IS NULL OR (timezone('IST', last_played_at))::date < (timezone('IST', NOW()))::date - 1)`
      );
      
      logger.info(`Gamification Scheduler: Daily streak resets complete. Users updated: ${resetRes.rowCount}`);

      // Log the execution
      await query(
        `INSERT INTO gamification_reset_logs (id, last_run_at, last_period_key)
         VALUES ('daily_reset', NOW(), $1)
         ON CONFLICT (id) DO UPDATE SET last_run_at = EXCLUDED.last_run_at, last_period_key = EXCLUDED.last_period_key`,
        [istDateStr]
      );
    } catch (err) {
      logger.error('Gamification Scheduler: Error in processDailyReset:', err);
    }
  }

  private async processWeeklyReset(mondayDateStr: string): Promise<void> {
    try {
      // Check if weekly reset has already run for this calendar week (represented by its Monday date string)
      const logRes = await query<{ last_period_key: string }>(
        `SELECT last_period_key FROM gamification_reset_logs WHERE id = 'weekly_reset'`
      );
      
      if (logRes.rows.length > 0 && logRes.rows[0].last_period_key === mondayDateStr) {
        logger.info(`Gamification Scheduler: Weekly reset already executed for this week (${mondayDateStr}). Skipping.`);
        return;
      }

      logger.info(`Gamification Scheduler: Running weekly leaderboard reset & rewards for week starting ${mondayDateStr}...`);
      
      // 1. Fetch top 3 winners of the week for each target_exam (must have score > 0)
      const winnersRes = await query<{
        user_id: string;
        target_exam: string;
        total_score: number;
        rank: string;
        name: string;
      }>(
        `WITH ranked AS (
           SELECT lb.user_id,
                  COALESCE(NULLIF(TRIM(u.target_exam), ''), 'general') AS target_exam,
                  lb.total_score,
                  u.name,
                  ROW_NUMBER() OVER (
                    PARTITION BY COALESCE(NULLIF(TRIM(u.target_exam), ''), 'general')
                    ORDER BY lb.total_score DESC, lb.updated_at ASC
                  ) AS rank
           FROM leaderboard lb
           INNER JOIN users u ON u.id = lb.user_id AND u.is_active = true
           WHERE lb.total_score > 0
             AND NOT (
               u.role IN ('admin', 'test', 'tester')
               OR u.email ILIKE '%test%'
               OR u.email ILIKE '%example.com%'
               OR u.email = 'bot@nebulaquiz.com'
               OR u.name ILIKE '%test%'
               OR u.name ILIKE '%tester%'
               OR u.name ILIKE '%Load Player%'
             )
         )
         SELECT user_id, target_exam, total_score, rank, name
         FROM ranked
         WHERE rank <= 3`
      );

      // 2. Distribute rewards
      for (const winner of winnersRes.rows) {
        const userId = winner.user_id;
        const rankNum = parseInt(winner.rank, 10);
        const targetExam = winner.target_exam.toUpperCase();
        
        let gemsReward = 0;
        let winColumn = '';
        let medal = '';
        
        if (rankNum === 1) {
          gemsReward = 50;
          winColumn = 'weekly_wins_gold';
          medal = '🥇 Gold';
        } else if (rankNum === 2) {
          gemsReward = 30;
          winColumn = 'weekly_wins_silver';
          medal = '🥈 Silver';
        } else if (rankNum === 3) {
          gemsReward = 15;
          winColumn = 'weekly_wins_bronze';
          medal = '🥉 Bronze';
        }
        
        if (gemsReward > 0 && winColumn) {
          logger.info(`Weekly Reward: Gifting ${winner.name} (${userId}) Rank ${rankNum} with ${gemsReward} Gems for ${targetExam}`);
          
          // Add gems and wins count in single parameterized query
          await query(
            `UPDATE users 
             SET gems = gems + $2, ${winColumn} = ${winColumn} + 1, updated_at = NOW()
             WHERE id = $1`,
            [userId, gemsReward]
          );
          
          // Send FCM Notification
          try {
            const title = `Leaderboard Reward! ${medal}`;
            const body = `Congratulations! You finished Rank ${rankNum} in the weekly ${targetExam} Leaderboard. Here is your reward of ${gemsReward} Gems! 🎉`;
            const { sendNotificationToUser } = await import('../modules/notifications/fcm-admin.service');
            await sendNotificationToUser(userId, title, body, {
              route: '/home/leaderboard',
            });
          } catch (fcmErr) {
            logger.error(`Weekly Reward: Failed to send notification to user ${userId}:`, fcmErr);
          }
        }
      }

      // 3. Clear/Truncate leaderboard table
      logger.info('Gamification Scheduler: Clearing weekly leaderboard scores...');
      await query(`TRUNCATE TABLE leaderboard`);
      
      // Invalidate caches
      const { invalidateLeaderboardCaches } = await import('../modules/leaderboard/leaderboard.service');
      await invalidateLeaderboardCaches();

      // Log the execution
      await query(
        `INSERT INTO gamification_reset_logs (id, last_run_at, last_period_key)
         VALUES ('weekly_reset', NOW(), $1)
         ON CONFLICT (id) DO UPDATE SET last_run_at = EXCLUDED.last_run_at, last_period_key = EXCLUDED.last_period_key`,
        [mondayDateStr]
      );
      
      logger.info('Gamification Scheduler: Weekly reset completed successfully.');
    } catch (err) {
      logger.error('Gamification Scheduler: Error in processWeeklyReset:', err);
    }
  }
}

function blockBody(body: string): boolean {
  return typeof body === 'string' && body.trim().length > 0;
}

export function getISTDateString(d: Date): string {
  const istTime = d.getTime() + (5.5 * 60 * 60 * 1000);
  const istDate = new Date(istTime);
  const yyyy = istDate.getUTCFullYear();
  const mm = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(istDate.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getISTMondayDateString(d: Date): string {
  const istTime = d.getTime() + (5.5 * 60 * 60 * 1000);
  const istDate = new Date(istTime);
  const day = istDate.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mondayTime = istTime + (diff * 24 * 60 * 60 * 1000);
  const mondayDate = new Date(mondayTime);
  const yyyy = mondayDate.getUTCFullYear();
  const mm = String(mondayDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(mondayDate.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const aiEngagementService = new AIEngagementService();
