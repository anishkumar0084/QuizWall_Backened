# Manual QA checklist (before prod cut)

- [ ] Guest / device play cap (`ANONYMOUS_QUIZ_LIMIT`) — play without account until limit, then forced sign-up path.
- [ ] Daily challenge loads and completes; score persists.
- [ ] Quiz submit / score — duplicate submit with same `Idempotency-Key` replays cached response.
- [ ] Google Sign-In end-to-end (correct `GOOGLE_OAUTH_CLIENT_ID` on server and client).
- [ ] Email/password register, login, logout, refresh token.
- [ ] Forgot password / OTP flow (if enabled).
- [ ] Leaderboard updates after a scored quiz.
- [ ] Admin panel: login, categories, users, AI question generation (staging key), config/mobile ads.
- [ ] FCM: register token from app; test push from Firebase Console (data payload per app docs).
- [ ] Admin HTTPS + API `CORS_ORIGIN` includes admin origin only in production.
