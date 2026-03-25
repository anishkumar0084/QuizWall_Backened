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
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-1.5-flash',
  ADMIN_SECRET_KEY: process.env.ADMIN_SECRET_KEY || '',
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  /** Max completed quizzes without an account (per device id). */
  ANONYMOUS_QUIZ_LIMIT: Math.max(1, parseInt(process.env.ANONYMOUS_QUIZ_LIMIT || '2', 10)),
};
