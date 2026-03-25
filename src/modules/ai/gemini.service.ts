import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { HttpError } from '../../utils/httpError';

export interface GeneratedQuestion {
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

function parseQuestions(raw: string): GeneratedQuestion[] {
  let text = raw.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/i, '');
  }
  const parsed = JSON.parse(text) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('Expected JSON array');
  }
  const out: GeneratedQuestion[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const q: GeneratedQuestion = {
      question: String(o.question ?? ''),
      option_a: String(o.option_a ?? o.optionA ?? ''),
      option_b: String(o.option_b ?? o.optionB ?? ''),
      option_c: String(o.option_c ?? o.optionC ?? ''),
      option_d: String(o.option_d ?? o.optionD ?? ''),
      correct_option: String(o.correct_option ?? o.correctOption ?? 'A').toUpperCase() as 'A' | 'B' | 'C' | 'D',
      explanation: String(o.explanation ?? ''),
    };
    if (!['A', 'B', 'C', 'D'].includes(q.correct_option)) {
      q.correct_option = 'A';
    }
    if (
      q.question &&
      q.option_a &&
      q.option_b &&
      q.option_c &&
      q.option_d
    ) {
      out.push(q);
    }
  }
  return out;
}

export class GeminiService {
  async generateQuestions(
    categoryName: string,
    difficulty: string,
    count = 10,
    language: 'en' | 'hi' = 'en'
  ): Promise<GeneratedQuestion[]> {
    if (!config.GEMINI_API_KEY) {
      throw new HttpError(503, 'AI service not configured (GEMINI_API_KEY)');
    }
    const genAI = new GoogleGenerativeAI(config.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL });

    const langLabel = language === 'hi' ? 'Hindi' : 'English';
    const prompt = `Generate ${count} multiple choice quiz questions about ${categoryName}.
Difficulty level: ${difficulty}.
Language: ${langLabel}.
Return ONLY a valid JSON array, no extra text, no markdown:
[{ "question": string, "option_a": string, "option_b": string,
   "option_c": string, "option_d": string,
   "correct_option": "A"|"B"|"C"|"D",
   "explanation": string }]`;

    const run = async (): Promise<GeneratedQuestion[]> => {
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      return parseQuestions(text);
    };

    try {
      const first = await run();
      if (first.length >= Math.min(count, 3)) {
        return first.slice(0, count);
      }
    } catch (e) {
      logger.warn(`Gemini first attempt failed: ${e}`);
    }
    try {
      const second = await run();
      return second.slice(0, count);
    } catch (e) {
      logger.error(`Gemini failed: ${e}`);
      throw new HttpError(502, 'Failed to generate questions');
    }
  }
}

export const geminiService = new GeminiService();
