# Release checklist (API, admin, mobile)

## API (Docker / VPS)

- [ ] `NODE_ENV=production` with **non-wildcard** `CORS_ORIGIN` (comma-separated HTTPS origins).
- [ ] `GOOGLE_OAUTH_CLIENT_ID` set to production OAuth client.
- [ ] Strong `JWT_SECRET`, `JWT_REFRESH_SECRET`, `REDIS_PASSWORD`, `GEMINI_API_KEY`, `ADMIN_SECRET_KEY` (if used).
- [ ] `APP_VERSION` / `GIT_COMMIT` set in deploy pipeline for traceability (`GET /health`).
- [ ] TLS via nginx; certificates valid; renewal automated (see `docs/RUNBOOK.md`).
- [ ] Backup job for Postgres; migration run before deploy (`docs/MIGRATIONS.md`).
- [ ] Monitor `/health` externally; alert on non-200.

## Admin (Vite static build)

- [ ] `VITE_API_URL` points to production API origin (HTTPS, no trailing slash).
- [ ] `npm run build` and host `dist/` over HTTPS.
- [ ] Smoke: login, dashboard load, one write action.

## Flutter (Android / iOS)

- [ ] Bump `version:` in `pubspec.yaml` (build number for store).
- [ ] Release build with production API:
  `flutter build apk --dart-define=API_BASE_URL=https://<your-api>/v1`
  (and parallel `appbundle` / iOS as needed).
- [ ] Play App Signing / iOS certificates; internal testing track before production.
- [ ] Firebase: Crashlytics mapping for release; FCM production; App Check policy reviewed.
- [ ] ProGuard/R8: test release build on a physical device.

## Staging smoke

- [ ] Full pass of `docs/MANUAL_QA.md` on staging URLs and staging OAuth/keys.
