-- Migration to add question_ids column to quiz_sessions for tracking play history
ALTER TABLE quiz_sessions
  ADD COLUMN IF NOT EXISTS question_ids UUID[] NOT NULL DEFAULT '{}';
