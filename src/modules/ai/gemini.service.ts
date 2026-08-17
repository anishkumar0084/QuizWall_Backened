import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import { HttpError } from '../../utils/httpError';
import { sanitizeQuestionContent } from '../../utils/sanitize.util';
import { remoteConfigService } from '../config/remote-config.service';

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((v) => {
        clearTimeout(t);
        resolve(v);
      })
      .catch((e) => {
        clearTimeout(t);
        reject(e);
      });
  });
}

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
    
    // Parse raw question data
    const rawQuestion = {
      question: String(o.question ?? ''),
      option_a: String(o.option_a ?? o.optionA ?? ''),
      option_b: String(o.option_b ?? o.optionB ?? ''),
      option_c: String(o.option_c ?? o.optionC ?? ''),
      option_d: String(o.option_d ?? o.optionD ?? ''),
      explanation: String(o.explanation ?? ''),
    };
    
    // Sanitize all text fields to prevent XSS and remove HTML
    const sanitized = sanitizeQuestionContent(rawQuestion);
    
    const q: GeneratedQuestion = {
      question: sanitized.question,
      option_a: sanitized.option_a,
      option_b: sanitized.option_b,
      option_c: sanitized.option_c,
      option_d: sanitized.option_d,
      explanation: sanitized.explanation || '',
      correct_option: String(o.correct_option ?? o.correctOption ?? 'A').toUpperCase() as 'A' | 'B' | 'C' | 'D',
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

/** Older IDs (e.g. gemini-1.5-flash) often return 404 on current generativelanguage.googleapis.com. */
const GEMINI_MODEL_FALLBACKS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'] as const;

async function generateTextWithModelFallback(
  genAI: GoogleGenerativeAI,
  prompt: string
): Promise<string> {
  const chain = [...new Set([config.GEMINI_MODEL, ...GEMINI_MODEL_FALLBACKS])];
  let lastErr: unknown;
  for (const modelId of chain) {
    try {
      const model = genAI.getGenerativeModel({ model: modelId });
      const result = await withTimeout(
        model.generateContent(prompt),
        config.GEMINI_REQUEST_TIMEOUT_MS,
        `Gemini ${modelId}`
      );
      return result.response.text();
    } catch (e) {
      lastErr = e;
      logger.warn(`Gemini model "${modelId}" failed: ${e}`);
    }
  }
  throw lastErr;
}

export class GeminiService {
  async getApiKey(): Promise<string> {
    try {
      const row = await remoteConfigService.getRow();
      if (row.gemini_api_key && row.gemini_api_key.trim()) {
        return row.gemini_api_key.trim();
      }
    } catch (e) {
      logger.warn(`Failed to fetch gemini_api_key from DB: ${e}`);
    }
    return config.GEMINI_API_KEY;
  }

  async generateQuestions(
    categoryName: string,
    difficulty: string,
    count = 10,
    language: 'en' | 'hi' = 'en'
  ): Promise<GeneratedQuestion[]> {
    const apiKey = await this.getApiKey();
    if (!apiKey) {
      throw new HttpError(503, 'AI service not configured (GEMINI_API_KEY)');
    }
    const genAI = new GoogleGenerativeAI(apiKey);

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
      const text = await generateTextWithModelFallback(genAI, prompt);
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
  async generateExplanation(
    questionText: string,
    options: string[],
    correctOption: string
  ): Promise<string> {
    const apiKey = await this.getApiKey();
    if (!apiKey) {
      throw new HttpError(503, 'AI service not configured (GEMINI_API_KEY)');
    }
    const genAI = new GoogleGenerativeAI(apiKey);

    const prompt = `Provide a detailed step-by-step explanation for the following question.
Question: "${questionText}"
Options:
A: ${options[0]}
B: ${options[1]}
C: ${options[2]}
D: ${options[3]}
Correct Option: ${correctOption}

Your explanation should:
1. Clearly state the correct option.
2. Explain the core concept behind the question in simple terms.
3. Break down the step-by-step logic or derivation to reach the correct answer.
4. Explain why the other options are incorrect.

Keep it detailed, engaging, and format it clearly with bullet points or paragraphs. Do not return any JSON or code blocks, just return the plain explanation text (Markdown is allowed).`;

    try {
      const text = await generateTextWithModelFallback(genAI, prompt);
      return text.trim();
    } catch (e) {
      logger.error(`Gemini explanation generation failed: ${e}`);
      throw new HttpError(502, 'Failed to generate explanation');
    }
  }

  async generateNudgeMessage(
    userName: string,
    targetExam: string,
    weakSubject: string | null,
    streakCount: number,
    isStreakAtRisk: boolean
  ): Promise<string> {
    const apiKey = await this.getApiKey();
    if (!apiKey) {
      return `Hey ${userName}, upgrade to premium to boost your ${targetExam} prep!`;
    }
    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = `Generate a personalized premium plan purchase nudge message for a user of our quiz app, NebulaQuiz AI.
User name: ${userName}
Target Exam they are preparing for: ${targetExam}
Weak Subject (if any): ${weakSubject || 'General'}
Current Daily Streak: ${streakCount}
Is Streak At Risk of resetting today? ${isStreakAtRisk ? 'Yes' : 'No'}

Write a short, engaging, and highly persuasive nudge message in Hinglish (a blend of Hindi and English written in Latin script) encouraging the user to upgrade to premium.
Tone: Supportive, motivational, student-friendly, and slightly urgent.
Rules:
- Address the student's exam preparation context (NEET, JEE, SSC, UPSC, etc.).
- If they have a weak subject, mention that premium offers detailed AI explanations and practice questions in that subject to help them improve.
- If their streak is at risk, emphasize saving it.
- Keep the response short (max 2 sentences, 30-40 words).
- Do not output any markdown formatting, quotes, or JSON. Just the raw text.`;

    try {
      const text = await generateTextWithModelFallback(genAI, prompt);
      return text.trim();
    } catch (e) {
      logger.warn(`Failed to generate personalized AI nudge: ${e}`);
      return `Hey ${userName}, upgrade to premium to boost your ${targetExam} prep!`;
    }
  }
}

export const geminiService = new GeminiService();
