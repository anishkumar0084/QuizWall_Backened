import { query } from '../../config/database';

export type AchievementIcon = 'bolt' | 'school' | 'local_fire_department' | 'science' | 'emoji_events' | 'rocket_launch';

export interface AchievementDto {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
  icon: AchievementIcon;
}

type Metrics = {
  totalScore: number;
  streak: number;
  gamesPlayed: number;
  dailyChallengeCount: number;
  questClaims: number;
};

async function safeQuestClaimCount(userId: string): Promise<number> {
  try {
    const r = await query(`SELECT COUNT(*)::int AS c FROM user_quest_claims WHERE user_id = $1`, [userId]);
    return Number((r.rows[0] as { c: number }).c ?? 0);
  } catch {
    return 0;
  }
}

async function loadMetrics(userId: string): Promise<Metrics> {
  const [uRow, dcRow] = await Promise.all([
    query(
      `SELECT u.total_score, u.current_streak, COALESCE(lb.total_quizzes, 0)::int AS games_played
       FROM users u
       LEFT JOIN leaderboard lb ON lb.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    ),
    query(
      `SELECT COUNT(*)::int AS c
       FROM quiz_sessions
       WHERE user_id = $1 AND COALESCE(is_practice_review, false) = false AND is_daily_challenge = true`,
      [userId]
    ),
  ]);
  const questClaims = await safeQuestClaimCount(userId);

  if (uRow.rows.length === 0) {
    return {
      totalScore: 0,
      streak: 0,
      gamesPlayed: 0,
      dailyChallengeCount: 0,
      questClaims: 0,
    };
  }
  const ur = uRow.rows[0] as { total_score: number; current_streak: number; games_played: number };
  const dc = (dcRow.rows[0] as { c: number }).c ?? 0;
  return {
    totalScore: Number(ur.total_score ?? 0),
    streak: Number(ur.current_streak ?? 0),
    gamesPlayed: Number(ur.games_played ?? 0),
    dailyChallengeCount: Number(dc ?? 0),
    questClaims,
  };
}

/** NEET‑first wording; badges are universally achievable. */
function buildAchievements(m: Metrics): AchievementDto[] {
  const defs: Omit<AchievementDto, 'progress' | 'unlocked'>[] = [
    {
      id: 'first_neet_drill',
      title: 'First NEET drill',
      description: 'Finish one graded quiz session (not practice-review only).',
      target: 1,
      icon: 'school',
    },
    {
      id: 'pcb_consistency',
      title: 'PCB rhythm',
      description: 'Complete 15 quiz sessions — build daily NEET stamina.',
      target: 15,
      icon: 'science',
    },
    {
      id: 'exam_streak',
      title: 'Exam-week streak',
      description: 'Hit a 7-day study streak on the calendar.',
      target: 7,
      icon: 'local_fire_department',
    },
    {
      id: 'daily_challenge_warrior',
      title: 'Daily challenge warrior',
      description: 'Clear 5 daily challenge runs (any difficulty).',
      target: 5,
      icon: 'bolt',
    },
    {
      id: 'quest_grinder',
      title: 'Mission board',
      description: 'Claim any quest reward at least twice.',
      target: 2,
      icon: 'rocket_launch',
    },
    {
      id: 'score_milestone_neet',
      title: 'Syllabus score surge',
      description: 'Reach 10,000 total score points across quizzes.',
      target: 10_000,
      icon: 'emoji_events',
    },
  ];

  return defs.map((d) => {
    let prog = 0;
    switch (d.id) {
      case 'first_neet_drill':
        prog = m.gamesPlayed;
        break;
      case 'pcb_consistency':
        prog = m.gamesPlayed;
        break;
      case 'exam_streak':
        prog = m.streak;
        break;
      case 'daily_challenge_warrior':
        prog = m.dailyChallengeCount;
        break;
      case 'quest_grinder':
        prog = m.questClaims;
        break;
      case 'score_milestone_neet':
        prog = m.totalScore;
        break;
      default:
        prog = 0;
    }
    const capped = Math.min(prog, d.target);
    return {
      ...d,
      progress: capped,
      unlocked: prog >= d.target,
    };
  });
}

export async function getAchievementsForUser(userId: string): Promise<AchievementDto[]> {
  const m = await loadMetrics(userId);
  return buildAchievements(m);
}
