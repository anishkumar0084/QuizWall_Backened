# Admin panel — production bootstrap

## 1. Create admin user (once per environment)

From `quizwala-backend` with `.env` pointing at target DB:

```bash
npm run create-admin -- ops@yourcompany.com 'Use-A-Strong-Password-Here' "Operations"
```

- Existing email → role set to `admin`, password updated.
- New email → new user with `role = admin`.

## 2. Login

Open admin URL → `/login` → use that email/password. Non-admin accounts are rejected in the UI.

## 3. Backend requirements

| Variable | Notes |
| -------- | ----- |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Strong random values in production |
| `CORS_ORIGIN` | Include `https://admin.yourdomain.com` (comma-separated) |
| `GEMINI_API_KEY` | If using AI question generation |
| `REDIS_*` | Required for AI quotas and rate limits |

Optional: `ADMIN_SECRET_KEY` for `X-Admin-Secret` header (automation). The React admin panel uses JWT only.

## 4. Firebase (push notifications)

1. Firebase Console → Project settings → Service accounts → Generate new private key.
2. Admin → **App control** → paste JSON → Save.
3. Backend writes to `data/firebase-service-account.json` (not in git).

Rotate keys if a JSON file was ever committed to source control.

## 5. Smoke checklist

See [`MANUAL_QA.md`](./MANUAL_QA.md) — admin section (P1-4).

## 6. Security

- Do not commit `.env` or Firebase JSON.
- Use HTTPS for admin and API.
- Limit who receives admin credentials; prefer separate ops accounts per person when possible.
