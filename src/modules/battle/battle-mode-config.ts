import type { BattleMode } from './live-battle.types';

export type ModeConfig = {
  questionCount: number;
  secondsPerQuestion: number;
  difficulty: 'easy' | 'medium' | 'hard';
  suddenDeath: boolean;
};

export function modeConfig(mode: BattleMode): ModeConfig {
  switch (mode) {
    case 'quick':
      return { questionCount: 5, secondsPerQuestion: 30, difficulty: 'medium', suddenDeath: false };
    case 'classic':
      return { questionCount: 10, secondsPerQuestion: 45, difficulty: 'medium', suddenDeath: false };
    case 'ranked':
      return { questionCount: 15, secondsPerQuestion: 45, difficulty: 'medium', suddenDeath: false };
    case 'sudden':
      return { questionCount: 12, secondsPerQuestion: 30, difficulty: 'medium', suddenDeath: true };
    default:
      return { questionCount: 10, secondsPerQuestion: 45, difficulty: 'medium', suddenDeath: false };
  }
}

export function queueKey(mode: BattleMode, categoryId: string | null, studyGoalSlug: string): string {
  const cat = categoryId ?? 'random';
  const goal = studyGoalSlug.trim().toLowerCase() || 'general';
  return `${goal}:${mode}:${cat}`;
}
