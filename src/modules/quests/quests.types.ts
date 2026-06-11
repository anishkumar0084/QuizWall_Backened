export type QuestTab = 'daily' | 'weekly' | 'special';

export type QuestDifficulty = 'easy' | 'medium' | 'hard' | 'legendary';

export interface QuestDefinition {
  id: string;
  tab: QuestTab;
  iconEmoji: string;
  difficulty: QuestDifficulty;
  title: string;
  description: string;
  target: number;
  rewardXp: number;
  rewardGems: number;
  condition?: {
    metric: string;
    categoryId?: string;
  };
}


export interface QuestProgressDto {
  id: string;
  tab: QuestTab;
  iconEmoji: string;
  difficulty: QuestDifficulty;
  title: string;
  description: string;
  target: number;
  current: number;
  rewardXp: number;
  rewardGems: number;
  /** ISO 8601 — end of daily (UTC) or weekly window for UI countdown. */
  expiresAt: string;
  completed: boolean;
  /** `completed && !claimed`. */
  claimable: boolean;
  claimed: boolean;
}

export interface QuestsOverviewDto {
  quests: QuestProgressDto[];
  summary: {
    /** Daily quests finished (current ≥ target) today. */
    dailyDone: number;
    dailyTotal: number;
    /** All-time claim count (any tab) in the last 30 UTC days (approx. “completed” stat). */
    completedLast30Days: number;
    /** Sum of XP amounts from claims in the last 30 UTC days. */
    xpEarnedLast30Days: number;
    /** Non-claimed quests with progress not yet complete. */
    activeIncomplete: number;
    /** Gems gained from quest claims in the last 30 UTC days. */
    gemsEarnedLast30Days: number;
  };
}
