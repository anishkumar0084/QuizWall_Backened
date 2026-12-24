<div align="center">

# NebulaQuiz AI (QuizWala) — Backend API

**Production-ready REST & real-time WebSocket backend powering AI-generated quizzes, 1v1 live battles, gamification, payments, and admin operations.**

[![Node.js](https://img.shields.io/badge/Node.js-20%20LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Express](https://img.shields.io/badge/Express-4.18-000000?logo=express&logoColor=white)](https://expressjs.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma](https://img.shields.io/badge/Prisma-6.x-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)](https://redis.io)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socket.io&logoColor=white)](https://socket.io)
[![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ED?logo=docker&logoColor=white)](https://www.docker.com)
[![CI/CD](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?logo=github-actions&logoColor=white)](.github/workflows/deploy.yml)
[![Gemini AI](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?logo=google&logoColor=white)](https://ai.google.dev)

[Mobile App Repository](https://github.com/anishkumar0084/QuizWala) · [Admin Panel Repository](https://github.com/anishkumar0084/QuizWala_admin) · [API Guide](API_DOCUMENTATION_GUIDE.md) · [Production Checklist](PRODUCTION_CHECKLIST.md)

</div>

---

## Overview

**NebulaQuiz AI (QuizWala) Backend** is a modular, Dockerized TypeScript backend built for scale, reliability, and low-latency gameplay. It powers both the **Flutter mobile client** and the **React admin operations panel** with:

- Versioned REST APIs (`/v1/*`) documented with **OpenAPI 3.0 / Swagger UI**
- Real-time **1v1 live quiz battles** via **Socket.IO** with reconnection state recovery
- **Google Gemini AI** question generation & explanations with Redis burst protection and XSS sanitization
- **Razorpay & RevenueCat** webhook/payment flows and usage-based monetization nudges
- **Observability & SRE readiness** via Prometheus `/metrics`, Sentry error tracking, Winston JSON logs, request ID tracing, and `/health` + `/health/ready` probes

| Service | Stack | Repository |
| :--- | :--- | :--- |
| **Backend API** (this repo) | Node.js, TypeScript, Express, PostgreSQL, Redis, Socket.IO, Gemini AI | [`QuizWall_Backened`](https://github.com/anishkumar0084/QuizWall_Backened) |
| **Mobile App** | Flutter, Dart, Riverpod, GoRouter, Dio, Socket.IO | [`QuizWala`](https://github.com/anishkumar0084/QuizWala) |
| **Admin Ops Panel** | React 18, TypeScript, Vite, Tailwind CSS, Zustand, Recharts | [`QuizWala_admin`](https://github.com/anishkumar0084/QuizWala_admin) |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        APP["Flutter Mobile App\n(QuizWala)"]
        ADM["React Admin Panel\n(QuizWala_admin)"]
    end

    subgraph API["Node.js + TypeScript Server"]
        EXP["Express REST API (/v1/*)\nHelmet · CORS · Rate Limit · Swagger"]
        WS["Socket.IO (/battle)\nMatchmaking · Timers · Reconnect"]
        AI["AI Engagement & Gemini Service\nRate-Limited · Sanitized"]
    end

    subgraph Data["Data & Caching"]
        PG["PostgreSQL 16\n(pg Pool + Prisma · 28 Migrations)"]
        RD["Redis 7\n(Cache · Locks · Rate Limits · Idempotency)"]
    end

    subgraph External["External Integrations"]
        GEM["Google Gemini API"]
        FCM["Firebase Admin (FCM)"]
        CLD["Cloudinary (Avatars)"]
        PAY["Razorpay & RevenueCat Webhooks"]
    end

    subgraph Obs["Observability"]
        PROM["Prometheus (/metrics) & Grafana"]
        SEN["Sentry & Winston JSON Logs"]
    end

    APP -->|HTTPS / WSS| EXP
    APP -->|WSS| WS
    ADM -->|HTTPS| EXP
    EXP --> PG
    EXP --> RD
    WS --> PG
    WS --> RD
    AI --> GEM
    EXP --> FCM
    EXP --> CLD
    PAY -->|Webhooks| EXP
    EXP --> PROM
    EXP --> SEN
```

---

## Engineering Highlights

- **Security-First Design:** `helmet`, strict production CORS enforcement (rejects wildcard `*` in `NODE_ENV=production`), `bcryptjs` password hashing, short-lived JWT access tokens + refresh token rotation/revocation, `express-validator`, parameterized SQL queries, DOMPurify sanitization of AI output, and tiered `express-rate-limit` policies (general, auth, quiz submit/score, admin).
- **Concurrency & Data Integrity:** Atomic PostgreSQL transactions for user registration and shop purchases, Redis distributed locks for daily challenges, and `Idempotency-Key` replay caching on critical quiz endpoints.
- **Real-Time Battle Engine:** Dual-mounted Socket.IO paths (`/socket.io/` and `/v1/socket.io/`) under the `/battle` namespace with JWT handshake auth, study-goal-aware matchmaking, live opponent progress/commentary, daily limit enforcement, disconnect/reconnect recovery, and graceful shutdown draining.
- **AI Cost & Quality Guardrails:** Per-user and per-admin Redis rate windows for Gemini calls, request timeouts, automatic sanitization, and background autonomous engagement sync.
- **Observability Out of the Box:** Every request carries an `X-Request-ID` header across Morgan and Winston logs; slow-request monitoring flags latencies > 3s; `GET /metrics` exports Prometheus histograms, process memory, and DB pool stats; `GET /health/ready` verifies live PostgreSQL and Redis connectivity.
- **Automated Testing & Load Testing:** 16 Vitest test suites (unit, integration, Socket.IO battle tests, E2E flows, edge cases, payments, monetization) plus HTTP and WebSocket load-test scripts.
- **Automated CI/CD Pipeline:** Multi-stage non-root Alpine Docker image → Lint & Build → Push to **GHCR** → Automated SSH deploy to **DigitalOcean** via GitHub Actions on push to `main`.

---

## API Overview

Base URL: `/v1`  
Interactive Swagger UI (dev/staging): `http://localhost:3000/api-docs`  
OpenAPI JSON spec (dev/staging): `http://localhost:3000/api-docs.json`

### Health, Metrics & Webhooks

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Liveness probe (uptime, version, git commit) |
| `GET` | `/health/ready` | Readiness probe (verifies PostgreSQL + Redis; returns `503` if degraded) |
| `GET` | `/metrics` | Prometheus-format metrics (requests, latency, errors, memory, DB pool) |
| `POST` | `/webhook/razorpay` | Razorpay raw-body webhook receiver |
| `POST` | `/webhook/revenuecat` | RevenueCat subscription webhook receiver |

### Core REST Endpoints (`/v1`)

| Module | Endpoints | Highlights |
| :--- | :--- | :--- |
| **Auth** | `POST /auth/register`, `/login`, `/google`, `/refresh-token`, `/logout`, `/forgot-password`, `/verify-otp`, `/reset-password`, `GET /auth/me` | Email/password, Google OAuth, OTP reset flow, refresh-token revocation |
| **Quiz** | `GET /quiz/questions`, `/daily-challenge`, `/daily-challenge/status`, `/history`, `/category-stats`, `/mistakes-count`, `/practice-mistakes`, `POST /quiz/submit`, `/score`, `/explain/:questionId`, `/report/:questionId` | Guest/device play limit, AI explanations, mistake tracking, idempotent submit |
| **Friend Challenges** | `POST /quiz/challenges`, `GET /quiz/challenges/:code`, `POST /quiz/challenges/:code/submit` | Shareable challenge codes & head-to-head scoring |
| **Profile & Shop** | `GET/PATCH /profile/me`, `POST /profile/me/avatar`, `GET /profile/me/achievements`, `POST /profile/me/daily-reward/claim`, `/rewarded-ad-bonus`, `/rewarded-ad-life`, `/shop/purchase`, `/shop/consume`, `/fcm-token` | Cloudinary avatar upload, power-up shop (`fifty_fifty`, `skip`, `double_dip`, `time_freeze`, `lives_refill`), FCM registration |
| **Leaderboard** | `GET /leaderboard`, `GET /leaderboard/my-rank` | Paginated global & study-goal rankings |
| **Categories & Config** | `GET /categories`, `GET /categories/:id`, `POST/PUT/PATCH /categories/*` (admin), `GET /config/mobile`, `GET /config/study-goals` | Dynamic remote config & study goals |
| **Quests & Search** | `GET /quests`, `POST /quests/:questId/claim`, `GET /search`, `GET /search/players/:userId` | Daily quests & public player lookup |
| **Battle** | `GET /battle/stats`, `POST /battle/challenge` | Online stats & friend battle invites (live gameplay via Socket.IO) |
| **Payments & Monetization** | `GET /payments/status`, `/orders/:orderId/status`, `POST /payments/orders`, `/verify`, `/test-complete`, `POST /monetization/track`, `GET /monetization/nudge` | Order lifecycle, verification & conversion nudges |
| **Admin** | `/admin/dashboard`, `/users/*`, `/questions/*`, `/questions/generate`, `/questions/bulk`, `/categories`, `/study-goals`, `/friend-challenges`, `/leaderboard/*`, `/suspicious-logs`, `/daily/warm`, `/settings/*`, `/notifications/*`, `/ai/autonomous-sync` | RBAC-protected ops, AI bulk generation, remote config, push broadcasts & anti-cheat logs |

### Real-Time Socket.IO Events (`/battle` namespace)

Mounted on both `/socket.io/` and `/v1/socket.io/`. Clients authenticate using a JWT Bearer token in `handshake.auth.token` or the `Authorization` header.

| Direction | Event | Purpose |
| :--- | :--- | :--- |
| Client → Server | `battle:find_match` | Join matchmaking queue (`categoryId`, `mode`: `quick` \| `classic` \| `ranked` \| `sudden`) |
| Client → Server | `battle:cancel_match` | Leave matchmaking queue |
| Client → Server | `battle:answer` | Submit answer for current question (`roomId`, `questionId`, `selectedIndex`) |
| Server → Client | `battle:matched` / `battle:ready` | Match found & countdown start |
| Server → Client | `battle:question` / `battle:question_result` | Deliver next question & round evaluation |
| Server → Client | `battle:opponent_progress` / `battle:commentary` | Live opponent updates & battle commentary |
| Server → Client | `battle:opponent_disconnected` / `battle:opponent_reconnected` | Connection state events |
| Server → Client | `battle:reconnected_state` | Full active-room state sync on reconnect |
| Server → Client | `battle:finished` / `battle:error` | Final scores or limit/validation errors |

---

## Project Structure

```text
quizwala-backend/
├── .github/workflows/deploy.yml   # CI/CD: lint → build → Docker GHCR → DigitalOcean SSH deploy
├── database/migrations/           # 28 versioned SQL migrations (001–026)
├── monitoring/                    # Prometheus config, Grafana dashboard JSON & guide
├── prisma/                        # Prisma schema & client generation
├── scripts/                       # Integration test runner, HTTP & Socket.IO load tests, port helpers
├── src/
│   ├── config/                    # Env validation, PG pool, Prisma, Redis, Swagger, Sentry, Winston
│   ├── middlewares/               # Auth, admin RBAC, rate limiters, validation, error, request ID, perf
│   ├── modules/                   # Domain modules: admin, ai, auth, battle, categories, config,
│   │                              #   leaderboard, monetization, notifications, payments, profile,
│   │                              #   quests, quiz, search
│   ├── scripts/                   # CLI scripts: migrate, create-admin, create-tester
│   ├── services/                  # Shared services (e.g., AI engagement automation)
│   ├── types/                     # Shared TypeScript definitions
│   ├── utils/                     # JWT, sanitization, Prometheus metrics helpers
│   ├── app.ts                     # Express app, middlewares, health/metrics, routes
│   └── server.ts                  # Bootstrap, Socket.IO attach, graceful SIGTERM/SIGINT shutdown
├── tests/                         # 16 Vitest unit, integration, socket & E2E spec files
├── Dockerfile                     # Multi-stage non-root Alpine production image
├── Dockerfile.dev                 # Hot-reload development container
├── docker-compose.yml             # Local stack (API + PostgreSQL 16 + Redis 7)
├── docker-compose.prod.yml        # Production stack with healthchecks & AOF Redis persistence
├── API_DOCUMENTATION_GUIDE.md     # Detailed Swagger & API testing guide
└── PRODUCTION_CHECKLIST.md        # 100+ item production readiness checklist
```

---

## Getting Started

### Prerequisites

- Node.js `20+`
- Docker & Docker Compose (recommended for PostgreSQL 16 & Redis 7)

### Option A: Quick Start with Docker

```bash
# 1. Clone the repository
git clone https://github.com/anishkumar0084/QuizWall_Backened.git
cd QuizWall_Backened

# 2. Create environment file and fill in required keys
cp .env.example .env

# 3. Start API, PostgreSQL, and Redis
npm run docker:dev

# 4. Run migrations & create an admin account (in another terminal)
npm run migrate
npm run create-admin -- admin@yourdomain.com "StrongPassword123!" "Ops Admin"
```

### Option B: Local Node.js Development

```bash
# 1. Install dependencies (auto-runs prisma generate)
npm ci

# 2. Configure environment variables
cp .env.example .env

# 3. Start only Postgres & Redis containers
npm run docker:db

# 4. Apply SQL migrations
npm run migrate

# 5. Start dev server with hot reload (port 3000)
npm run dev
```

Open Swagger UI at **http://localhost:3000/api-docs** and check readiness at **http://localhost:3000/health/ready**.

---

## Environment Variables

Copy [`.env.example`](.env.example) to `.env`. Never commit real credentials.

| Group | Key Variables |
| :--- | :--- |
| **Core** | `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `APP_VERSION`, `GIT_COMMIT`, `LOG_JSON_STDOUT` |
| **Database & Cache** | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` |
| **Auth & Security** | `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, `GOOGLE_OAUTH_CLIENT_ID`, `ADMIN_SECRET_KEY` |
| **AI & Rate Guardrails** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_GENERATION_MAX_PER_WINDOW`, `ADMIN_AI_GENERATION_MAX_PER_WINDOW`, `GEMINI_REQUEST_TIMEOUT_MS` |
| **Gameplay & Limits** | `ANONYMOUS_QUIZ_LIMIT`, `LIVES_MAX`, `LIFE_REFILL_MS`, `QUIZ_SCORE_PER_CORRECT`, `QUIZ_MAX_QUESTIONS_PER_SESSION`, `IDEMPOTENCY_TTL_SECONDS` |
| **Email (OTP)** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE`, `PASSWORD_RESET_OTP_TTL_MS` |
| **Media** | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |

---

## Testing, Monitoring & Load Testing

```bash
# Unit & smoke tests (Vitest)
npm test

# Coverage report
npm run test:coverage

# Full integration suite (requires PostgreSQL & Redis)
npm run test:integration

# HTTP & WebSocket load tests
npm run test:load
npm run test:load-socket

# Lint & TypeScript build
npm run lint
npm run build
```

Prometheus scraping config and a ready-to-import Grafana dashboard live in [`monitoring/`](monitoring/README.md).

---

## CI/CD & Production Deployment

Every push to `main` triggers [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. **Lint & Build:** Installs dependencies (`npm ci`), runs ESLint, and compiles TypeScript.
2. **Docker Publish:** Builds the multi-stage non-root Alpine image and pushes `:latest` and `:<git-sha>` to **GitHub Container Registry (GHCR)**.
3. **Production Deploy:** Copies `docker-compose.prod.yml` to the DigitalOcean server, pulls the new image, and restarts containers with zero manual steps. On startup, the API container runs `node dist/scripts/migrate.js && node dist/server.js`.

For pre-launch hardening steps, see [`PRODUCTION_CHECKLIST.md`](PRODUCTION_CHECKLIST.md).

---

## Key Scripts Reference

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Free port & start hot-reload TypeScript server |
| `npm run build` / `npm start` | Compile TypeScript & run production bundle |
| `npm run migrate` | Run pending SQL database migrations |
| `npm run create-admin` | Create an admin user for the Ops Dashboard |
| `npm run docker:db` / `docker:dev` / `docker:prod` | Manage local/prod Docker stacks |
| `npm run test` / `test:coverage` / `test:integration` | Run Vitest unit, coverage, and integration suites |
| `npm run test:load` / `test:load-socket` | Benchmark HTTP & Socket.IO performance |

---

## Author

**Anish Kumar**
- GitHub: [@anishkumar0084](https://github.com/anishkumar0084)
- Companion Repos: [Mobile App](https://github.com/anishkumar0084/QuizWala) · [Admin Panel](https://github.com/anishkumar0084/QuizWala_admin)

If this architecture or codebase helped you, consider leaving a ⭐!
