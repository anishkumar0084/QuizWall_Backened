import type { Namespace, Socket } from 'socket.io';

export type BattleMode = 'quick' | 'classic' | 'ranked' | 'sudden';

export type WaitingPlayer = {
  socketId: string;
  userId: string;
  name: string;
  categoryId: string | null;
  mode: BattleMode;
  /** Matches `users.target_exam` — only players with same goal match. */
  studyGoalSlug: string;
};

export type BattlePlayer = {
  userId: string;
  socketId: string;
  name: string;
};

export type ActiveBattleRoom = {
  id: string;
  categoryId: string;
  categoryName: string;
  mode: BattleMode;
  suddenDeath: boolean;
  secondsPerQuestion: number;
  questions: Record<string, unknown>[];
  players: [BattlePlayer, BattlePlayer];
  currentIndex: number;
  scores: Record<string, number>;
  correctCounts: Record<string, number>;
  /** Current question only: selected option index, or undefined until timeout (missing = timeout). */
  roundAnswers: Partial<Record<string, number | null>>;
  questionTimer: NodeJS.Timeout | null;
  ended: boolean;
  questionSentAt?: number;
};

export type LiveBattleNamespace = Namespace;

export type AuthSocket = Socket & {
  data: { userId?: string; displayName?: string; studyGoalSlug?: string };
};
