# Database migrations

Apply SQL migrations with the tracker (not only Docker first-boot):

```bash
cd quizwala-backend
cp .env.example .env   # or use your real .env
npm run migrate
```

**Production deploy order**

1. Backup PostgreSQL (`docker/scripts/backup-postgres.sh` or your managed backup).
2. Run `npm run migrate` against the target database (same schema the API will use).
3. Build and deploy the API container/image.
4. Verify `GET /health/ready` returns `200`.

For a database that already has tables from an older Docker init flow, use once:

```bash
npm run migrate:baseline
```

then future `npm run migrate` only applies new files under `database/migrations/`.
