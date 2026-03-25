# QuizWala Backend — Cursor AI Complete Setup Prompt (Docker Version)

> Is file ko Cursor AI mein open karo aur poora content paste karo.
> Cursor tumhara poora Node.js backend Docker ke saath set up kar dega.

---

## CURSOR PROMPT — COPY FROM HERE

```
You are a senior Node.js backend architect. I have an existing project at:
C:\Users\91919\quizproject\quizwala-backend

This folder already has a basic package.json from npm init.
Build a complete, production-grade REST API backend for "QuizWala" —
an AI-powered quiz app for the Indian market.
Use Docker for containerization instead of PM2.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TECH STACK
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- Runtime: Node.js 20 Alpine with TypeScript
- Framework: Express.js
- Database: PostgreSQL 16
- Cache: Redis 7
- AI: Google Gemini 1.5 Flash API
- Auth: JWT (access token 7d + refresh token 30d)
- Validation: express-validator
- Security: helmet, cors, express-rate-limit
- Logging: winston + morgan
- Container: Docker + Docker Compose
- Reverse Proxy: Nginx (in Docker)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
COMPLETE FOLDER STRUCTURE — CREATE ALL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

quizwala-backend/
├── src/
│   ├── server.ts
│   ├── app.ts
│   ├── config/
│   │   ├── database.ts
│   │   ├── redis.ts
│   │   ├── env.ts
│   │   └── logger.ts
│   ├── middlewares/
│   │   ├── auth.middleware.ts
│   │   ├── admin.middleware.ts
│   │   ├── error.middleware.ts
│   │   ├── validate.middleware.ts
│   │   └── rateLimit.middleware.ts
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.routes.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.validator.ts
│   │   ├── quiz/
│   │   │   ├── quiz.routes.ts
│   │   │   ├── quiz.controller.ts
│   │   │   ├── quiz.service.ts
│   │   │   └── quiz.validator.ts
│   │   ├── categories/
│   │   │   ├── categories.routes.ts
│   │   │   ├── categories.controller.ts
│   │   │   └── categories.service.ts
│   │   ├── leaderboard/
│   │   │   ├── leaderboard.routes.ts
│   │   │   ├── leaderboard.controller.ts
│   │   │   └── leaderboard.service.ts
│   │   ├── ai/
│   │   │   └── gemini.service.ts
│   │   └── admin/
│   │       ├── admin.routes.ts
│   │       ├── admin.controller.ts
│   │       └── admin.service.ts
│   ├── utils/
│   │   ├── response.util.ts
│   │   ├── jwt.util.ts
│   │   ├── hash.util.ts
│   │   └── cache.util.ts
│   └── types/
│       └── index.ts
├── database/
│   ├── migrations/
│   │   ├── 001_create_users.sql
│   │   ├── 002_create_categories.sql
│   │   ├── 003_create_questions.sql
│   │   ├── 004_create_quiz_sessions.sql
│   │   ├── 005_create_leaderboard.sql
│   │   └── 006_create_refresh_tokens.sql
│   └── seeds/
│       ├── categories.seed.sql
│       └── run.ts
├── docker/
│   └── nginx/
│       └── nginx.conf                   # Nginx reverse proxy config
├── Dockerfile                           # Node.js app container
├── docker-compose.yml                   # All services together
├── docker-compose.prod.yml              # Production overrides
├── .dockerignore
├── .env.example
├── .env                                 # gitignored
├── .gitignore
├── tsconfig.json
└── package.json

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATABASE SCHEMA — POSTGRESQL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

001_create_users.sql:
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  avatar VARCHAR(500),
  role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_active BOOLEAN DEFAULT true,
  total_score INTEGER DEFAULT 0,
  current_streak INTEGER DEFAULT 0,
  best_streak INTEGER DEFAULT 0,
  last_played_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_total_score ON users(total_score DESC);

002_create_categories.sql:
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  name_hindi VARCHAR(100),
  description TEXT,
  icon VARCHAR(100),
  color VARCHAR(20),
  is_active BOOLEAN DEFAULT true,
  question_count INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW()
);

003_create_questions.sql:
CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  option_a VARCHAR(500) NOT NULL,
  option_b VARCHAR(500) NOT NULL,
  option_c VARCHAR(500) NOT NULL,
  option_d VARCHAR(500) NOT NULL,
  correct_option CHAR(1) NOT NULL CHECK (correct_option IN ('A','B','C','D')),
  explanation TEXT,
  difficulty VARCHAR(10) DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  language VARCHAR(10) DEFAULT 'en' CHECK (language IN ('en','hi')),
  source VARCHAR(20) DEFAULT 'ai' CHECK (source IN ('ai','manual')),
  is_active BOOLEAN DEFAULT true,
  play_count INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_questions_category ON questions(category_id);
CREATE INDEX idx_questions_difficulty ON questions(difficulty);
CREATE INDEX idx_questions_active ON questions(is_active);

004_create_quiz_sessions.sql:
CREATE TABLE quiz_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID REFERENCES categories(id),
  total_questions INTEGER NOT NULL,
  correct_answers INTEGER DEFAULT 0,
  score INTEGER DEFAULT 0,
  time_taken_seconds INTEGER DEFAULT 0,
  is_daily_challenge BOOLEAN DEFAULT false,
  completed_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_sessions_user ON quiz_sessions(user_id);
CREATE INDEX idx_sessions_daily ON quiz_sessions(is_daily_challenge, completed_at);

005_create_leaderboard.sql:
CREATE TABLE leaderboard (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  total_score INTEGER DEFAULT 0,
  total_quizzes INTEGER DEFAULT 0,
  avg_score DECIMAL(5,2) DEFAULT 0,
  rank INTEGER,
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_leaderboard_score ON leaderboard(total_score DESC);

006_create_refresh_tokens.sql:
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  token VARCHAR(500) UNIQUE NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_token ON refresh_tokens(token);

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DOCKER FILES — GENERATE WITH EXACT CODE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

--- Dockerfile ---
# Multi-stage build for smaller image
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY tsconfig.json ./
COPY src ./src
RUN npm install typescript ts-node --save-dev
RUN npx tsc

FROM node:20-alpine AS production
WORKDIR /app
RUN addgroup -g 1001 -S nodejs && adduser -S quizwala -u 1001
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./
USER quizwala
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => r.statusCode === 200 ? process.exit(0) : process.exit(1))"
CMD ["node", "dist/server.js"]

--- docker-compose.yml (Development) ---
version: '3.9'

services:
  api:
    build:
      context: .
      dockerfile: Dockerfile
      target: builder
    container_name: quizwala-api
    command: npx ts-node src/server.ts
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=development
    env_file:
      - .env
    volumes:
      - ./src:/app/src
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    restart: unless-stopped
    networks:
      - quizwala-network

  postgres:
    image: postgres:16-alpine
    container_name: quizwala-postgres
    environment:
      POSTGRES_DB: ${DB_NAME}
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./database/migrations:/docker-entrypoint-initdb.d
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER} -d ${DB_NAME}"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - quizwala-network

  redis:
    image: redis:7-alpine
    container_name: quizwala-redis
    command: redis-server --requirepass ${REDIS_PASSWORD:-quizwala_redis}
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - quizwala-network

volumes:
  postgres_data:
  redis_data:

networks:
  quizwala-network:
    driver: bridge

--- docker-compose.prod.yml (Production - Digital Ocean) ---
version: '3.9'

services:
  api:
    build:
      context: .
      dockerfile: Dockerfile
      target: production
    container_name: quizwala-api
    environment:
      - NODE_ENV=production
    env_file:
      - .env
    expose:
      - "3000"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    restart: always
    networks:
      - quizwala-network

  postgres:
    image: postgres:16-alpine
    container_name: quizwala-postgres
    environment:
      POSTGRES_DB: ${DB_NAME}
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER} -d ${DB_NAME}"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: always
    networks:
      - quizwala-network

  redis:
    image: redis:7-alpine
    container_name: quizwala-redis
    command: redis-server --requirepass ${REDIS_PASSWORD} --appendonly yes
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "-a", "${REDIS_PASSWORD}", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: always
    networks:
      - quizwala-network

  nginx:
    image: nginx:alpine
    container_name: quizwala-nginx
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./docker/nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
    depends_on:
      - api
    restart: always
    networks:
      - quizwala-network

volumes:
  postgres_data:
  redis_data:

networks:
  quizwala-network:
    driver: bridge

--- docker/nginx/nginx.conf ---
events {
  worker_connections 1024;
}

http {
  upstream quizwala_api {
    server api:3000;
    keepalive 32;
  }

  # Rate limiting
  limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;

  server {
    listen 80;
    server_name api.quizwala.in;
    return 301 https://$server_name$request_uri;
  }

  server {
    listen 443 ssl http2;
    server_name api.quizwala.in;

    ssl_certificate /etc/letsencrypt/live/api.quizwala.in/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.quizwala.in/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    # Security headers
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";

    # Gzip
    gzip on;
    gzip_types application/json;

    location / {
      limit_req zone=api burst=20 nodelay;
      proxy_pass http://quizwala_api;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection 'upgrade';
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto $scheme;
      proxy_cache_bypass $http_upgrade;
      proxy_read_timeout 60s;
    }
  }
}

--- .dockerignore ---
node_modules
dist
.env
*.log
.git
.gitignore
README.md
coverage
.nyc_output

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ALL SOURCE FILES — GENERATE WITH FULL CODE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. src/server.ts
   - Import app from app.ts
   - Listen on PORT from env
   - Graceful shutdown:
     * On SIGTERM/SIGINT → close HTTP server
     * Then close DB pool
     * Then close Redis connection
     * Then process.exit(0)
   - Log: "QuizWala API running on port ${PORT}"

2. src/app.ts
   - Express app setup
   - helmet() security headers
   - cors() with CORS_ORIGIN from env
   - compression() middleware
   - express.json() limit 10mb
   - morgan HTTP logging
   - Mount routes: /api/v1/auth, /api/v1/categories,
     /api/v1/quiz, /api/v1/leaderboard, /api/v1/admin
   - GET /health → { status:'ok', timestamp, uptime }
   - 404 handler
   - Global error middleware at bottom

3. src/config/env.ts
   - dotenv.config()
   - Export typed config:
     NODE_ENV, PORT(3000),
     DB_HOST, DB_PORT(5432), DB_NAME, DB_USER, DB_PASSWORD,
     JWT_SECRET, JWT_EXPIRES_IN('7d'),
     JWT_REFRESH_SECRET, JWT_REFRESH_EXPIRES_IN('30d'),
     REDIS_HOST, REDIS_PORT(6379), REDIS_PASSWORD,
     GEMINI_API_KEY, GEMINI_MODEL('gemini-1.5-flash'),
     ADMIN_SECRET_KEY, CORS_ORIGIN
   - Validate required vars on startup, throw if missing

4. src/config/database.ts
   - pg Pool: max:10, idleTimeoutMillis:30000
   - export pool
   - export async query(text, params) helper
   - Test connection on startup, log success

5. src/config/redis.ts
   - createClient with host/port/password from env
   - Connect with error handling
   - export redisClient
   - Log connection status

6. src/config/logger.ts
   - Winston with:
     * Console transport (colorized, dev only)
     * File: logs/error.log (error level)
     * File: logs/combined.log (all levels, prod only)
   - Format: [timestamp] [level]: message

7. src/types/index.ts
   - Interface User
   - Interface Category
   - Interface Question
   - Interface QuizSession
   - Interface LeaderboardEntry { rank, user_id, name, avatar, total_score, total_quizzes }
   - Interface JwtPayload { userId: string, email: string, role: string }
   - Interface ApiResponse<T> { success: boolean, message: string, data?: T, meta?: any }
   - Extend Express Request: req.user?: JwtPayload

8. src/utils/response.util.ts
   - success(res, data, message='Success', statusCode=200)
   - error(res, message='Error', statusCode=400, errors?)
   - paginated(res, data, total, page, limit, message='Success')

9. src/utils/jwt.util.ts
   - generateAccessToken(userId, email, role) → string
   - generateRefreshToken(userId) → string
   - verifyAccessToken(token) → JwtPayload
   - verifyRefreshToken(token) → { userId: string }

10. src/utils/hash.util.ts
    - hashPassword(password) → Promise<string> (rounds=12)
    - comparePassword(plain, hash) → Promise<boolean>

11. src/utils/cache.util.ts
    - getCache<T>(key): Promise<T | null>
    - setCache(key, value, ttlSeconds): Promise<void>
    - deleteCache(key): Promise<void>
    - deleteCacheByPattern(pattern): Promise<void>

12. src/middlewares/auth.middleware.ts
    - authenticate middleware:
      * Get token from Authorization: Bearer <token>
      * verifyAccessToken(token)
      * Attach decoded to req.user
      * 401 if missing/invalid/expired

13. src/middlewares/admin.middleware.ts
    - requireAdmin middleware:
      * Check req.user.role === 'admin'
      * 403 if not admin

14. src/middlewares/error.middleware.ts
    - Global error handler (err, req, res, next)
    - Handle specific errors:
      * JsonWebTokenError → 401
      * TokenExpiredError → 401 "Token expired"
      * PG unique violation (23505) → 409 "Already exists"
      * PG foreign key (23503) → 400 "Invalid reference"
      * ValidationError → 400
      * Default → 500
    - Log all errors with winston
    - Never expose stack trace in production

15. src/middlewares/validate.middleware.ts
    - Import validationResult from express-validator
    - If errors → return error(res, 'Validation failed', 400, errors.array())
    - Else → next()

16. src/middlewares/rateLimit.middleware.ts
    - generalLimiter: 100 requests / 15 min
    - authLimiter: 10 requests / 15 min
    - quizLimiter: 30 requests / 1 min
    - Custom message in response

17. src/modules/auth/auth.validator.ts
    - registerValidator:
      * name: notEmpty, trim, isLength(2,100)
      * email: isEmail, normalizeEmail
      * password: isLength(min:8), matches(/[A-Z]/), matches(/[0-9]/)
    - loginValidator:
      * email: isEmail
      * password: notEmpty

18. src/modules/auth/auth.service.ts
    - register(name, email, password):
      * Check email exists → 409 if yes
      * hashPassword
      * INSERT user
      * INSERT leaderboard entry for user
      * generateAccessToken + generateRefreshToken
      * INSERT refresh_token to DB
      * Return { user (no password), accessToken, refreshToken }
    - login(email, password):
      * Find user by email → 404 if not found
      * Check is_active → 403 if inactive
      * comparePassword → 401 if wrong
      * generateAccessToken + generateRefreshToken
      * INSERT refresh_token
      * Return { user, accessToken, refreshToken }
    - refreshAccessToken(token):
      * Find token in DB, check not expired
      * verifyRefreshToken
      * generateAccessToken
      * Return { accessToken }
    - logout(userId, refreshToken):
      * DELETE from refresh_tokens WHERE token=$1 AND user_id=$2
    - getProfile(userId):
      * SELECT user with stats (no password_hash)

19. src/modules/auth/auth.controller.ts
    Full controller using authService with proper try/catch:
    - register → 201 on success
    - login → 200 with tokens
    - refreshToken → 200 with new access token
    - logout → 200
    - getProfile → 200 with user data

20. src/modules/auth/auth.routes.ts
    - POST /register → [authLimiter, registerValidator, validate, register]
    - POST /login → [authLimiter, loginValidator, validate, login]
    - POST /refresh-token → refreshToken
    - POST /logout → [authenticate, logout]
    - GET /me → [authenticate, getProfile]

21. src/modules/categories/categories.service.ts
    - getAllActive(): SELECT all active categories ORDER BY sort_order
    - getById(id): single category or 404
    - create(data): INSERT category (admin)
    - update(id, data): UPDATE category (admin)
    - toggle(id): flip is_active (admin)

22. src/modules/categories/categories.controller.ts + routes.ts
    - GET / → getAllActive (public)
    - GET /:id → getById (public)
    - POST / → [authenticate, requireAdmin, create]
    - PUT /:id → [authenticate, requireAdmin, update]
    - PATCH /:id/toggle → [authenticate, requireAdmin, toggle]

23. src/modules/ai/gemini.service.ts
    - Initialize: new GoogleGenerativeAI(GEMINI_API_KEY)
    - generateQuestions(categoryName, difficulty, count=10, language='en'):
      * model: gemini-1.5-flash
      * prompt:
        "Generate ${count} multiple choice quiz questions about ${categoryName}.
         Difficulty level: ${difficulty}.
         Language: ${language === 'hi' ? 'Hindi' : 'English'}.
         Return ONLY a valid JSON array, no extra text, no markdown:
         [{ question: string, option_a: string, option_b: string,
            option_c: string, option_d: string,
            correct_option: 'A'|'B'|'C'|'D',
            explanation: string }]"
      * Parse JSON response carefully
      * Validate each question has all fields
      * Return Question[] or throw on failure
    - Retry once on failure

24. src/modules/quiz/quiz.service.ts
    - getQuestions(categoryId, difficulty, count=10):
      * Cache key: `quiz:cat:${categoryId}:diff:${difficulty}`
      * Check Redis cache → return if hit
      * Query DB: SELECT questions WHERE category_id AND difficulty AND is_active
      * If DB count < 10 → call geminiService.generateQuestions()
      * Save new questions to DB
      * Update category question_count
      * Cache result for 3600 seconds
      * Shuffle and return (WITHOUT correct_option field)
    - submitQuiz(userId, { categoryId, answers, timeTakenSeconds, isDailyChallenge }):
      * answers: [{ questionId, selectedOption }]
      * Fetch correct options from DB for all questionIds
      * Calculate: score = correctCount * 10
      * INSERT quiz_session
      * UPDATE users SET total_score = total_score + score
      * Update streak logic:
        - If last_played_at is yesterday → increment streak
        - If last_played_at is today → keep streak
        - If older → reset streak to 1
      * UPDATE users SET current_streak, best_streak, last_played_at
      * Call leaderboardService.updateLeaderboard(userId, score)
      * Increment play_count for all answered questions
      * Return { score, correctCount, totalQuestions,
                 newTotalScore, currentStreak,
                 breakdown: [{ questionId, correct, selectedOption, correctOption }] }
    - getDailyChallenge(userId):
      * Daily questions same for all — use date as seed
      * Cache key: `daily:${today_date}`
      * Check if user already completed today
      * Return questions or { alreadyCompleted: true, completedAt }
    - getHistory(userId, page=1, limit=10):
      * Paginated quiz_sessions for user with category name

25. src/modules/quiz/quiz.validator.ts
    - submitValidator:
      * categoryId: isUUID
      * answers: isArray, notEmpty
      * answers.*.questionId: isUUID
      * answers.*.selectedOption: isIn(['A','B','C','D'])
      * timeTakenSeconds: isInt(min:0)

26. src/modules/quiz/quiz.controller.ts + routes.ts
    - GET /questions?categoryId=&difficulty= → [authenticate, quizLimiter, getQuestions]
    - POST /submit → [authenticate, submitValidator, validate, submitQuiz]
    - GET /daily-challenge → [authenticate, getDailyChallenge]
    - GET /history → [authenticate, getHistory]

27. src/modules/leaderboard/leaderboard.service.ts
    - getGlobal(limit=50):
      * Cache key: 'leaderboard:global', TTL: 300s
      * SELECT leaderboard JOIN users ORDER BY total_score DESC LIMIT limit
      * Add rank numbers
    - getMyRank(userId):
      * Get user's leaderboard entry + rank
      * Get nearby users (2 above, 2 below)
      * Return { myEntry, nearby, totalPlayers }
    - updateLeaderboard(userId, scoreToAdd):
      * INSERT or UPDATE leaderboard (upsert)
      * Recalculate ranks with ROW_NUMBER() OVER (ORDER BY total_score DESC)
      * Invalidate 'leaderboard:global' cache

28. src/modules/leaderboard/leaderboard.controller.ts + routes.ts
    - GET / → getGlobal (public)
    - GET /my-rank → [authenticate, getMyRank]

29. src/modules/admin/admin.service.ts
    - getDashboardStats():
      * Total users count
      * DAU: users with last_played_at = today
      * Total questions count (active)
      * Total quiz sessions today
      * Top 5 categories by play count
      * New users this week (last 7 days)
      * Total revenue estimate (mock: DAU * 0.001 USD)
    - getUsers(page, limit, search):
      * Paginated, search by name/email ILIKE
      * Include quiz count per user
    - toggleUser(userId):
      * Flip is_active, return updated user
    - generateAIQuestions(categoryId, count, difficulty, language):
      * Get category name
      * Call geminiService.generateQuestions
      * Bulk INSERT to questions table
      * Update category question_count
      * Return { generated: count, questions }
    - getQuestions(categoryId, page, limit, difficulty):
      * Paginated questions for category
    - deleteQuestion(questionId):
      * Soft delete: SET is_active = false

30. src/modules/admin/admin.controller.ts + routes.ts
    All routes require [authenticate, requireAdmin]:
    - GET /dashboard → getDashboardStats
    - GET /users?page=&limit=&search= → getUsers
    - PATCH /users/:id/toggle → toggleUser
    - POST /questions/generate → generateAIQuestions
    - GET /questions?categoryId=&page=&difficulty= → getQuestions
    - DELETE /questions/:id → deleteQuestion

31. database/seeds/categories.seed.sql:
    INSERT INTO categories (name, name_hindi, description, icon, color, sort_order) VALUES
    ('General Knowledge', 'सामान्य ज्ञान', 'Test your GK', 'brain', '#6C63FF', 1),
    ('Science', 'विज्ञान', 'Physics, Chemistry, Biology', 'flask', '#4ECDC4', 2),
    ('History', 'इतिहास', 'Indian and World History', 'book', '#FFBE0B', 3),
    ('Sports', 'खेल', 'Cricket, Football and more', 'trophy', '#06D6A0', 4),
    ('Bollywood', 'बॉलीवुड', 'Hindi Cinema', 'film', '#EF476F', 5),
    ('Technology', 'तकनीक', 'IT, Computers, AI', 'cpu', '#118AB2', 6),
    ('Geography', 'भूगोल', 'India and World Geography', 'map', '#26A96C', 7),
    ('Current Affairs', 'करंट अफेयर्स', 'Latest News and Events', 'newspaper', '#FF9500', 8);

32. database/seeds/run.ts:
    - Import pg pool
    - Read and run categories.seed.sql
    - Log success/failure

33. .env.example:
    NODE_ENV=development
    PORT=3000
    DB_HOST=postgres
    DB_PORT=5432
    DB_NAME=quizwala_db
    DB_USER=quizwala_user
    DB_PASSWORD=QuizWala@2024
    JWT_SECRET=quizwala_jwt_secret_change_this_in_production_min32
    JWT_EXPIRES_IN=7d
    JWT_REFRESH_SECRET=quizwala_refresh_secret_change_this_in_production
    JWT_REFRESH_EXPIRES_IN=30d
    REDIS_HOST=redis
    REDIS_PORT=6379
    REDIS_PASSWORD=quizwala_redis_2024
    GEMINI_API_KEY=your_gemini_api_key_here
    GEMINI_MODEL=gemini-1.5-flash
    ADMIN_SECRET_KEY=quizwala_admin_secret
    CORS_ORIGIN=http://localhost:3001

34. .gitignore:
    node_modules/
    dist/
    .env
    logs/
    *.log
    .DS_Store
    coverage/

35. tsconfig.json:
    {
      "compilerOptions": {
        "target": "ES2020",
        "module": "commonjs",
        "outDir": "./dist",
        "rootDir": "./src",
        "strict": true,
        "esModuleInterop": true,
        "skipLibCheck": true,
        "resolveJsonModule": true,
        "sourceMap": true,
        "noUnusedLocals": true,
        "noImplicitReturns": true
      },
      "include": ["src/**/*"],
      "exclude": ["node_modules", "dist"]
    }

36. package.json (replace existing):
    {
      "name": "quizwala-backend",
      "version": "1.0.0",
      "description": "QuizWala AI Quiz App Backend",
      "main": "dist/server.js",
      "scripts": {
        "dev": "nodemon --exec ts-node src/server.ts",
        "build": "tsc",
        "start": "node dist/server.js",
        "docker:dev": "docker-compose up --build",
        "docker:prod": "docker-compose -f docker-compose.prod.yml up -d --build",
        "docker:down": "docker-compose down",
        "docker:logs": "docker-compose logs -f api",
        "seed": "ts-node database/seeds/run.ts",
        "lint": "eslint src/**/*.ts --fix"
      },
      "dependencies": {
        "express": "^4.18.2",
        "pg": "^8.11.3",
        "bcryptjs": "^2.4.3",
        "jsonwebtoken": "^9.0.2",
        "express-validator": "^7.0.1",
        "express-rate-limit": "^7.1.5",
        "helmet": "^7.1.0",
        "cors": "^2.8.5",
        "dotenv": "^16.3.1",
        "winston": "^3.11.0",
        "compression": "^1.7.4",
        "redis": "^4.6.10",
        "@google/generative-ai": "^0.21.0",
        "uuid": "^9.0.1",
        "morgan": "^1.10.0",
        "express-async-errors": "^3.1.1"
      },
      "devDependencies": {
        "typescript": "^5.3.2",
        "ts-node": "^10.9.2",
        "nodemon": "^3.0.2",
        "@types/express": "^4.17.21",
        "@types/pg": "^8.10.9",
        "@types/bcryptjs": "^2.4.6",
        "@types/jsonwebtoken": "^9.0.5",
        "@types/cors": "^2.8.17",
        "@types/compression": "^1.7.5",
        "@types/morgan": "^1.9.9",
        "@types/uuid": "^9.0.7",
        "@types/node": "^20.10.0"
      }
    }

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CODING RULES — FOLLOW STRICTLY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

1. ALL functions async/await — no callbacks
2. ALL DB queries parameterized ($1,$2) — no string concat
3. ALL passwords bcrypt rounds=12
4. NEVER return password_hash in response
5. ALL responses use response.util.ts format
6. Use winston — never console.log
7. Redis cache: questions 1hr, leaderboard 5min
8. Validate ALL inputs before processing
9. Docker DB_HOST = 'postgres' (service name), not 'localhost'
10. Docker Redis HOST = 'redis' (service name), not 'localhost'

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
AFTER GENERATING FILES — RUN THESE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

npm install
cp .env.example .env
npx tsc --noEmit
npm run docker:dev

Test: curl http://localhost:3000/health

Generate ALL files now. No TODOs. No placeholders.
Full working TypeScript code in every file.
```

---

## Local Development — Kaise Chalayein

```bash
cd quizwala-backend

# 1. Dependencies install karo
npm install

# 2. .env file banao
cp .env.example .env
# Sirf GEMINI_API_KEY apna daalo — baaki sab as-is rakho

# 3. Docker se sab start karo (ek command!)
npm run docker:dev

# Yeh start hoga:
# ✅ Node.js API     → http://localhost:3000
# ✅ PostgreSQL      → localhost:5432 (auto migrations)
# ✅ Redis           → localhost:6379

# 4. Test karo
curl http://localhost:3000/health
```

---

## Digital Ocean Droplet Pe Deploy

```bash
# 1. Droplet pe Docker install karo
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# 2. Docker Compose install karo
sudo apt install docker-compose-plugin -y

# 3. Code upload karo
git clone https://github.com/anishkumar0084/QuizWala.git
cd QuizWala/quizwala-backend

# 4. Production .env banao
cp .env.example .env
nano .env  # Apni production values daalo

# 5. SSL certificate lo (free)
sudo apt install certbot -y
sudo certbot certonly --standalone -d api.quizwala.in

# 6. Production start karo
npm run docker:prod

# Done! API live hai https://api.quizwala.in
```

---

## API Routes Summary

```
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh-token
POST   /api/v1/auth/logout         (auth required)
GET    /api/v1/auth/me             (auth required)

GET    /api/v1/categories
GET    /api/v1/categories/:id

GET    /api/v1/quiz/questions      (auth required)
POST   /api/v1/quiz/submit         (auth required)
GET    /api/v1/quiz/daily-challenge (auth required)
GET    /api/v1/quiz/history        (auth required)

GET    /api/v1/leaderboard
GET    /api/v1/leaderboard/my-rank (auth required)

GET    /api/v1/admin/dashboard     (admin only)
GET    /api/v1/admin/users         (admin only)
PATCH  /api/v1/admin/users/:id/toggle (admin only)
POST   /api/v1/admin/questions/generate (admin only)
GET    /api/v1/admin/questions     (admin only)
DELETE /api/v1/admin/questions/:id (admin only)
```
