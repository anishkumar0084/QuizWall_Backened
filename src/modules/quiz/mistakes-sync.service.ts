import { query } from '../../config/database';

export async function applyMistakesFromBreakdown(
  userId: string,
  breakdown: { questionId: string; correct: boolean }[],
  categoryIdByQuestionId: Map<string, string>
): Promise<void> {
  for (const b of breakdown) {
    const catId = categoryIdByQuestionId.get(b.questionId);
    if (!catId) {
      continue;
    }
    if (b.correct) {
      await query(`DELETE FROM user_question_mistakes WHERE user_id = $1 AND question_id = $2`, [
        userId,
        b.questionId,
      ]);
    } else {
      await query(
        `INSERT INTO user_question_mistakes (user_id, question_id, category_id, wrong_count, last_wrong_at)
         VALUES ($1, $2, $3, 1, NOW())
         ON CONFLICT (user_id, question_id) DO UPDATE SET
           wrong_count = user_question_mistakes.wrong_count + 1,
           last_wrong_at = NOW(),
           category_id = EXCLUDED.category_id`,
        [userId, b.questionId, catId]
      );
    }
  }
}
