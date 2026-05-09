import { Request } from 'express';

export interface User {
  id: string;
  name: string;
  email: string;
  password_hash?: string;
  avatar?: string | null;
  role: string;
  is_active: boolean;
  total_score: number;
  current_streak: number;
  best_streak: number;
  last_played_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface Category {
  id: string;
  name: string;
  name_hindi?: string | null;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  is_active: boolean;
  question_count: number;
  sort_order: number;
  created_at: Date;
}

export interface Question {
  id: string;
  category_id: string;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation?: string | null;
  difficulty: string;
  language: string;
  source: string;
  is_active: boolean;
  play_count: number;
  created_at: Date;
}

export interface QuizSession {
  id: string;
  user_id: string;
  category_id: string | null;
  total_questions: number;
  correct_answers: number;
  score: number;
  time_taken_seconds: number;
  is_daily_challenge: boolean;
  completed_at: Date;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  name: string;
  avatar?: string | null;
  total_score: number;
  total_quizzes: number;
}

export interface JwtPayload {
  userId: string;
  email: string;
  role: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  meta?: Record<string, unknown>;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
  /** Set by `requireAnonymousDeviceWhenNoUser` when guest play sends `X-Device-Id`. */
  anonymousDeviceId?: string;
  /** Set by `/profile/me/avatar` (multer). */
  file?: Express.Multer.File;
}
