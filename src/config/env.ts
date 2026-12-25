import * as dotenv from 'dotenv';

dotenv.config();

function req(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v;
}

/**
 * pg/redis expect a hostname, not a URL. Mis-set env like
 * REDIS_HOST=http://localhost:5000 causes getaddrinfo ENOTFOUND "http://localhost:5000".
 */
function parseHostAndPort(raw: string, fallbackPort: number): { host: string; port: number } {
  const t = raw.trim();
  if (!t) {
    return { host: raw, port: fallbackPort };
  }
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      const host = u.hostname;
      const port = u.port ? parseInt(u.port, 10) : fallbackPort;
      return { host, port };
    } catch {
      return { host: t, port: fallbackPort };
    }
  }
  // "localhost:6379" without scheme
  if (t.includes(':') && !t.startsWith('[')) {
    const idx = t.lastIndexOf(':');
    const maybeHost = t.slice(0, idx);
    const maybePort = t.slice(idx + 1);
    if (maybePort && /^\d+$/.test(maybePort) && maybeHost.length > 0) {
      return { host: maybeHost, port: parseInt(maybePort, 10) };
    }
  }
  return { host: t, port: fallbackPort };
}

const dbHostRaw = req('DB_HOST');
const dbPortEnv = parseInt(process.env.DB_PORT || '5432', 10);
const dbConn = parseHostAndPort(dbHostRaw, dbPortEnv);

const redisHostRaw = req('REDIS_HOST');
const redisPortEnv = parseInt(process.env.REDIS_PORT || '6379', 10);
const redisConn = parseHostAndPort(redisHostRaw, redisPortEnv);

const isProduction = (process.env.NODE_ENV || 'development') === 'production';
const corsOriginRaw = (process.env.CORS_ORIGIN || '*').trim();
if (isProduction && corsOriginRaw === '*') {
  throw new Error(
    'CORS_ORIGIN must not be * in production — set explicit origins (comma-separated), e.g. https://app.example.com,https://admin.example.com'
  );
}

const googleOAuthFromEnv = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
if (isProduction && !googleOAuthFromEnv) {
  throw new Error('GOOGLE_OAUTH_CLIENT_ID is required in production');
}
/** Web client ID from Google Cloud Console (OAuth 2.0). Public; must match Flutter/google-services. */
const GOOGLE_OAUTH_CLIENT_ID =
  googleOAuthFromEnv || '461324171939-ccj54tv7f3328t66g2bsbi7531orbgih.apps.googleusercontent.com';

export const config = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3000', 10),
  DB_HOST: dbConn.host,
  DB_PORT: dbConn.port,
  DB_NAME: req('DB_NAME'),
  DB_USER: req('DB_USER'),
  DB_PASSWORD: req('DB_PASSWORD'),
  JWT_SECRET: req('JWT_SECRET'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  JWT_REFRESH_SECRET: req('JWT_REFRESH_SECRET'),
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  REDIS_HOST: redisConn.host,
  REDIS_PORT: redisConn.port,
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  /** Stable Flash for generateContent; 1.5 IDs often 404 on current API — override via env if needed. */
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  ADMIN_SECRET_KEY: process.env.ADMIN_SECRET_KEY || '',
  CORS_ORIGIN: corsOriginRaw || '*',
  GOOGLE_OAUTH_CLIENT_ID,
  /** Shown on GET /health for deploy verification (optional). */
  APP_VERSION: process.env.APP_VERSION || '1.0.0',
  /** Git SHA from CI/deploy pipeline (optional). */
  GIT_COMMIT: process.env.GIT_COMMIT || '',
  /** Production: JSON logs to stdout for Docker (default true in production). */
  LOG_JSON_STDOUT: process.env.LOG_JSON_STDOUT !== '0',
  /** Max completed quizzes without an account (per device id). */
  ANONYMOUS_QUIZ_LIMIT: Math.max(1, parseInt(process.env.ANONYMOUS_QUIZ_LIMIT || '2', 10)),
  /** Max AI question-generation calls per identity per window (Redis). */
  AI_GENERATION_MAX_PER_WINDOW: Math.max(
    0,
    parseInt(process.env.AI_GENERATION_MAX_PER_WINDOW || '24', 10)
  ),
  /** Window length in ms for AI generation quota (default 1 hour). */
  AI_GENERATION_WINDOW_MS: Math.max(
    60_000,
    parseInt(process.env.AI_GENERATION_WINDOW_MS || String(60 * 60 * 1000), 10)
  ),
  /** Admin panel AI question generation — separate higher cap per admin user (Redis). */
  ADMIN_AI_GENERATION_MAX_PER_WINDOW: Math.max(
    0,
    parseInt(process.env.ADMIN_AI_GENERATION_MAX_PER_WINDOW || '60', 10)
  ),
  ADMIN_AI_GENERATION_WINDOW_MS: Math.max(
    60_000,
    parseInt(process.env.ADMIN_AI_GENERATION_WINDOW_MS || String(60 * 60 * 1000), 10)
  ),
  /** Per-request timeout for Gemini generateContent (ms). */
  GEMINI_REQUEST_TIMEOUT_MS: Math.max(
    5000,
    parseInt(process.env.GEMINI_REQUEST_TIMEOUT_MS || '45000', 10)
  ),
  /** Must match app scoring (Flutter uses correct * 10). */
  QUIZ_SCORE_PER_CORRECT: Math.max(1, parseInt(process.env.QUIZ_SCORE_PER_CORRECT || '10', 10)),
  /** Max questions per quiz session (anti-abuse). */
  QUIZ_MAX_QUESTIONS_PER_SESSION: Math.max(1, parseInt(process.env.QUIZ_MAX_QUESTIONS_PER_SESSION || '50', 10)),
  /** POST /quiz/submit rate limit (per user). */
  QUIZ_SUBMIT_RATE_WINDOW_MS: Math.max(
    10_000,
    parseInt(process.env.QUIZ_SUBMIT_RATE_WINDOW_MS || '60000', 10)
  ),
  QUIZ_SUBMIT_RATE_MAX: Math.max(1, parseInt(process.env.QUIZ_SUBMIT_RATE_MAX || '25', 10)),
  /** POST /quiz/score rate limit (per user or guest device). */
  QUIZ_SCORE_RATE_WINDOW_MS: Math.max(
    10_000,
    parseInt(process.env.QUIZ_SCORE_RATE_WINDOW_MS || '60000', 10)
  ),
  QUIZ_SCORE_RATE_MAX: Math.max(1, parseInt(process.env.QUIZ_SCORE_RATE_MAX || '45', 10)),
  /** Redis TTL for Idempotency-Key replay cache (quiz submit/score). */
  IDEMPOTENCY_TTL_SECONDS: Math.max(60, parseInt(process.env.IDEMPOTENCY_TTL_SECONDS || '86400', 10)),
  /** Gems granted by POST /profile/me/daily-reward/claim (UTC once per day). */
  DAILY_REWARD_GEMS: Math.max(0, parseInt(process.env.DAILY_REWARD_GEMS || '5', 10)),
  /** Gems per completed rewarded ad (POST /profile/me/rewarded-ad-bonus). */
  REWARDED_AD_GEMS: Math.max(0, parseInt(process.env.REWARDED_AD_GEMS || '3', 10)),
  /** Max rewarded-ad gem grants per user per UTC day. */
  REWARDED_AD_MAX_PER_DAY: Math.max(0, parseInt(process.env.REWARDED_AD_MAX_PER_DAY || '8', 10)),
  /** Password reset OTP validity (ms). */
  PASSWORD_RESET_OTP_TTL_MS: Math.max(
    60_000,
    parseInt(process.env.PASSWORD_RESET_OTP_TTL_MS || String(10 * 60 * 1000), 10)
  ),
  /** Max failed OTP verify attempts per issued code. */
  PASSWORD_RESET_MAX_ATTEMPTS: Math.max(1, parseInt(process.env.PASSWORD_RESET_MAX_ATTEMPTS || '5', 10)),
  /** After OTP verified, window to call reset-password (ms). */
  PASSWORD_RESET_VERIFY_WINDOW_MS: Math.max(
    60_000,
    parseInt(process.env.PASSWORD_RESET_VERIFY_WINDOW_MS || String(15 * 60 * 1000), 10)
  ),
  /** Category / friend quizzes: max hearts (`users.lives_current` cap). */
  LIVES_MAX: Math.max(1, Math.min(15, parseInt(process.env.LIVES_MAX || '5', 10))),
  /** One heart every N milliseconds when below max (default 30 min). */
  LIFE_REFILL_MS: Math.max(
    60_000,
    parseInt(process.env.LIFE_REFILL_MS || String(30 * 60 * 1000), 10)
  ),

  /** Optional: profile avatar upload (`POST /v1/profile/me/avatar`). */
  CLOUDINARY_CLOUD_NAME: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
  CLOUDINARY_API_KEY: (process.env.CLOUDINARY_API_KEY || '').trim(),
  CLOUDINARY_API_SECRET: (process.env.CLOUDINARY_API_SECRET || '').trim(),
  SENTRY_DSN: (process.env.SENTRY_DSN || '').trim(),

  /** Global rate limit (general endpoints) */
  RATE_LIMIT_GENERAL_WINDOW_MS: Math.max(
    10_000,
    parseInt(process.env.RATE_LIMIT_GENERAL_WINDOW_MS || String(15 * 60 * 1000), 10)
  ),
  RATE_LIMIT_GENERAL_MAX: Math.max(
    1,
    parseInt(process.env.RATE_LIMIT_GENERAL_MAX || (isProduction ? '1000' : '2000'), 10)
  ),
  /** Auth endpoints rate limit (prevents brute-force) */
  RATE_LIMIT_AUTH_WINDOW_MS: Math.max(
    10_000,
    parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS || String(15 * 60 * 1000), 10)
  ),
  RATE_LIMIT_AUTH_MAX: Math.max(
    1,
    parseInt(process.env.RATE_LIMIT_AUTH_MAX || '60', 10)
  ),
  /** SMTP email delivery for password reset OTP in production */
  SMTP_HOST: (process.env.SMTP_HOST || '').trim(),
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_USER: (process.env.SMTP_USER || '').trim(),
  SMTP_PASS: (process.env.SMTP_PASS || process.env.SMTP_PASSWORD || '').trim(),
  SMTP_FROM: (process.env.SMTP_FROM || 'QuizWala <noreply@quizwala.com>').trim(),
  SMTP_SECURE: process.env.SMTP_SECURE === 'true' || process.env.SMTP_PORT === '465',
  /** Optional shared secret set in RevenueCat webhook Authorization header */
  REVENUECAT_WEBHOOK_SECRET: (process.env.REVENUECAT_WEBHOOK_SECRET || '').trim(),
};
