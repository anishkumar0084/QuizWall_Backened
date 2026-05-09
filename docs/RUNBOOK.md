# QuizWala operations runbook

## Dependency audit

Run `npm audit` in `quizwala-backend` and `quizwala-admin` before major releases. Some findings are **transitive** (e.g. `firebase-admin` / Google Cloud clients); treat `npm audit fix --force` with care because it can pin older majors. Re-run `npm audit` after `npm audit fix` (non-force) and track remaining items with upgrades to direct dependencies when vendors publish fixes.

## Health checks

- **Liveness:** `GET /health` — process up; includes `version`, optional `gitCommit`.
- **Readiness:** `GET /health/ready` — PostgreSQL `SELECT 1` + Redis `PING`. Use behind load balancers; expect `503` if a dependency is down.
- **External uptime:** ping `https://<api-host>/health` (e.g. UptimeRobot) every 1–5 minutes.

## Logs

- **Development:** colored console logs.
- **Production:** JSON lines to stdout when `LOG_JSON_STDOUT` is not `0` (default), plus `logs/error.log` and `logs/combined.log` under the process working directory. Point Docker logging drivers or agents at container stdout.

## TLS / Let’s Encrypt (nginx)

Certificates are mounted from `/etc/letsencrypt` (see `docker/nginx/nginx.conf`). Renew on the host (example):

```bash
sudo certbot renew --webroot -w /var/www/certbot
# Reload nginx after renew:
docker compose -f docker-compose.prod.yml exec nginx nginx -s reload
```

Add a **cron** job twice daily: `0 3,15 * * * certbot renew ...`.

## Database full / disk

1. Check volume usage on the host and inside `quizwala-postgres`.
2. Prune old rows only after backup (admin tools / SQL); prefer expanding disk or archiving.

## Redis down

1. API will return `503` on `/health/ready`.
2. Check container `quizwala-redis`: `docker logs quizwala-redis`.
3. Restore AOF/volume from backup if data corruption; restart Redis.

## Gemini rate limits / errors

1. Check `GEMINI_API_KEY` and quotas in Google AI Studio.
2. Tune `AI_GENERATION_MAX_PER_WINDOW` and `AI_GENERATION_WINDOW_MS` in `.env`.
3. Increase `GEMINI_REQUEST_TIMEOUT_MS` only if latency is network-related.

## Rotate JWT secrets

1. Schedule maintenance; expect all users to re-login.
2. Set new `JWT_SECRET` and `JWT_REFRESH_SECRET` in `.env`.
3. Redeploy API; optionally truncate `refresh_tokens` if you need a hard cutover.

## Redis memory

If Redis grows unexpectedly under load, review `maxmemory` / eviction policy on the Redis container or managed instance.

## PostgreSQL backups

- Script: `docker/scripts/backup-postgres.sh` (set `DB_USER` / `DB_NAME` to match `.env` or edit defaults).
- Schedule with **cron** on the host; store dumps off-server.
- **Restore drill:** restore to a staging DB at least once before production reliance.
