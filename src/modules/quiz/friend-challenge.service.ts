import { randomBytes } from 'crypto';
import { query } from '../../config/database';
import { assertCanPlayCategoryQuiz, consumeOneLifeAfterQuiz } from '../profile/lives.service';
import { config } from '../../config/env';
import { HttpError } from '../../utils/httpError';
import { applyMistakesFromBreakdown } from './mistakes-sync.service';
import { quizService } from './quiz.service';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CHALLENGE_TTL_MS = 72 * 3600 * 1000;

function randomInviteCode(len: number): string {
  const bytes = randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) {
    s += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return s;
}

type ChallengeRow = {
  id: string;
  invite_code: string;
  creator_id: string;
  opponent_id: string | null;
  category_id: string;
  difficulty: string;
  question_ids: string[];
  creator_score: number | null;
  creator_correct: number | null;
  creator_submitted_at: Date | null;
  opponent_score: number | null;
  opponent_correct: number | null;
  opponent_submitted_at: Date | null;
  expires_at: Date;
};

export class FriendChallengeService {
  private async allocateCode(): Promise<string> {
    for (let i = 0; i < 15; i++) {
      const c = randomInviteCode(8);
      const chk = await query(`SELECT 1 FROM friend_quiz_challenges WHERE invite_code = $1`, [c]);
      if (chk.rows.length === 0) {
        return c;
      }
    }
    throw new HttpError(503, 'Could not create invite code');
  }

  async create(
    userId: string,
    body: { categoryId: string; difficulty?: string; questionCount?: number }
  ) {
    const difficulty = body.difficulty || 'medium';
    const n = body.questionCount ?? 10;
    const count = Math.min(config.QUIZ_MAX_QUESTIONS_PER_SESSION, Math.max(5, n));

    const catRow = await query(`SELECT id FROM categories WHERE id = $1 AND is_active = true`, [
      body.categoryId,
    ]);
    if (catRow.rows.length === 0) {
      throw new HttpError(400, 'Invalid category');
    }

    await assertCanPlayCategoryQuiz(userId);

    const { questions, questionIds } = await quizService.getQuestionsOrderedForChallenge(
      body.categoryId,
      difficulty,
      count,
      `u:${userId}`
    );

    const code = await this.allocateCode();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);

    const ins = await query(
      `INSERT INTO friend_quiz_challenges (
        invite_code, creator_id, category_id, difficulty, question_ids, expires_at
      ) VALUES ($1, $2, $3, $4, $5::uuid[], $6)
      RETURNING id, invite_code, expires_at`,
      [code, userId, body.categoryId, difficulty, questionIds, expiresAt]
    );

    const row = ins.rows[0] as { id: string; invite_code: string; expires_at: Date };
    return {
      challengeId: row.id,
      inviteCode: row.invite_code,
      expiresAt: row.expires_at.toISOString(),
      categoryId: body.categoryId,
      difficulty,
      questions,
    };
  }

  private async loadByCode(code: string): Promise<ChallengeRow> {
    const r = await query(`SELECT * FROM friend_quiz_challenges WHERE invite_code = $1`, [code]);
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Challenge not found');
    }
    const ch = r.rows[0] as ChallengeRow;
    if (new Date(ch.expires_at).getTime() < Date.now()) {
      throw new HttpError(410, 'Challenge expired');
    }
    return ch;
  }

  async getByCode(userId: string, rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    if (code.length < 6) {
      throw new HttpError(400, 'Invalid code');
    }

    let ch = await this.loadByCode(code);
    const isCreator = ch.creator_id === userId;

    if (!isCreator) {
      if (ch.opponent_id != null && ch.opponent_id !== userId) {
        throw new HttpError(403, 'This challenge is full');
      }
      if (ch.opponent_id === null) {
        await assertCanPlayCategoryQuiz(userId);
        const up = await query(
          `UPDATE friend_quiz_challenges SET opponent_id = $2 WHERE id = $1 AND opponent_id IS NULL RETURNING *`,
          [ch.id, userId]
        );
        if (up.rows.length > 0) {
          ch = up.rows[0] as ChallengeRow;
        } else {
          ch = await this.loadByCode(code);
          if (ch.opponent_id !== userId) {
            throw new HttpError(403, 'This challenge is full');
          }
        }
      }
    }

    const isOpponent = ch.opponent_id === userId;
    if (!isCreator && !isOpponent) {
      throw new HttpError(403, 'Not allowed');
    }

    const qids = ch.question_ids.map((x) => String(x));
    const questions = await quizService.fetchQuestionsByIdsOrdered(qids);

    const role = isCreator ? 'creator' : 'opponent';
    const bothDone = ch.creator_submitted_at != null && ch.opponent_submitted_at != null;

    return {
      challengeId: ch.id,
      inviteCode: ch.invite_code,
      role,
      categoryId: ch.category_id,
      difficulty: ch.difficulty,
      questions,
      creatorSubmitted: !!ch.creator_submitted_at,
      opponentSubmitted: !!ch.opponent_submitted_at,
      creatorScore: ch.creator_score,
      creatorCorrect: ch.creator_correct,
      opponentScore: ch.opponent_score,
      opponentCorrect: ch.opponent_correct,
      expiresAt: new Date(ch.expires_at).toISOString(),
      youAlreadySubmitted:
        (isCreator && ch.creator_submitted_at != null) ||
        (isOpponent && ch.opponent_submitted_at != null),
      comparison: bothDone
        ? {
            creatorScore: ch.creator_score,
            opponentScore: ch.opponent_score,
            tie: (ch.creator_score ?? 0) === (ch.opponent_score ?? 0),
          }
        : null,
    };
  }

  async submit(
    userId: string,
    rawCode: string,
    body: {
      answers: { questionId: string; selectedOption: string }[];
      timeTakenSeconds: number;
    }
  ) {
    const code = rawCode.trim().toUpperCase();
    const r = await query(`SELECT * FROM friend_quiz_challenges WHERE invite_code = $1`, [code]);
    if (r.rows.length === 0) {
      throw new HttpError(404, 'Challenge not found');
    }
    const ch = r.rows[0] as ChallengeRow;
    if (new Date(ch.expires_at).getTime() < Date.now()) {
      throw new HttpError(410, 'Challenge expired');
    }

    const isCreator = ch.creator_id === userId;
    const isOpponent = ch.opponent_id === userId;
    if (!isCreator && !isOpponent) {
      throw new HttpError(403, 'Not part of this challenge');
    }

    if (isCreator && ch.creator_submitted_at) {
      throw new HttpError(400, 'Already submitted');
    }
    if (isOpponent && ch.opponent_submitted_at) {
      throw new HttpError(400, 'Already submitted');
    }

    const allowed = new Set(ch.question_ids.map((x) => String(x)));
    const { answers, timeTakenSeconds } = body;
    if (!answers.length) {
      throw new HttpError(400, 'No answers');
    }
    if (answers.length !== ch.question_ids.length) {
      throw new HttpError(400, 'Answer every question');
    }

    const seen = new Set<string>();
    for (const a of answers) {
      if (!allowed.has(a.questionId)) {
        throw new HttpError(400, 'Invalid question for this challenge');
      }
      if (seen.has(a.questionId)) {
        throw new HttpError(400, 'Duplicate question answer');
      }
      seen.add(a.questionId);
    }

    const ids = [...allowed];
    const qres = await query(
      `SELECT id, correct_option, category_id FROM questions WHERE id = ANY($1::uuid[])`,
      [ids]
    );
    const map = new Map(
      qres.rows.map((row) => [
        String((row as { id: string }).id),
        String((row as { correct_option: string }).correct_option),
      ])
    );
    const catMap = new Map(
      qres.rows.map((row) => [
        String((row as { id: string }).id),
        String((row as { category_id: string }).category_id),
      ])
    );

    const breakdown: { questionId: string; correct: boolean }[] = [];
    let correctCount = 0;
    for (const a of answers) {
      const co = map.get(a.questionId);
      if (!co) {
        throw new HttpError(400, 'Invalid question id');
      }
      const ok = co === a.selectedOption.toUpperCase();
      if (ok) {
        correctCount += 1;
      }
      breakdown.push({ questionId: a.questionId, correct: ok });
    }

    await applyMistakesFromBreakdown(userId, breakdown, catMap);
    const score = correctCount * config.QUIZ_SCORE_PER_CORRECT;

    if (isCreator) {
      await query(
        `UPDATE friend_quiz_challenges SET creator_score = $2, creator_correct = $3, creator_submitted_at = NOW() WHERE id = $1`,
        [ch.id, score, correctCount]
      );
    } else {
      await query(
        `UPDATE friend_quiz_challenges SET opponent_score = $2, opponent_correct = $3, opponent_submitted_at = NOW() WHERE id = $1`,
        [ch.id, score, correctCount]
      );
    }

    const fresh = (await query(`SELECT * FROM friend_quiz_challenges WHERE id = $1`, [ch.id]))
      .rows[0] as ChallengeRow;

    const bothDone = fresh.creator_submitted_at != null && fresh.opponent_submitted_at != null;
    const yourScore = isCreator ? fresh.creator_score : fresh.opponent_score;
    const theirScore = isCreator ? fresh.opponent_score : fresh.creator_score;

    await consumeOneLifeAfterQuiz(userId);

    return {
      yourScore: score,
      yourCorrect: correctCount,
      totalQuestions: ch.question_ids.length,
      timeTakenSeconds,
      waitingForOpponent: bothDone
        ? false
        : isCreator
          ? !fresh.opponent_submitted_at
          : !fresh.creator_submitted_at,
      comparison: bothDone
        ? {
            youWon: (yourScore ?? 0) > (theirScore ?? 0),
            tie: (yourScore ?? 0) === (theirScore ?? 0),
            yourScore,
            theirScore,
          }
        : null,
    };
  }
}

export const friendChallengeService = new FriendChallengeService();
