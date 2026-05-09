#!/usr/bin/env sh
# Scheduled PostgreSQL backup for docker-compose.prod (run on host with cron).
# Usage: ./docker/scripts/backup-postgres.sh [backup_dir]
# Requires: docker CLI, container name quizwala-postgres (see docker-compose.prod.yml).

set -eu
BACKUP_DIR="${1:-./backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"
FILE="${BACKUP_DIR}/quizwala_${STAMP}.sql.gz"

echo "Writing ${FILE} ..."
docker exec quizwala-postgres pg_dump -U "${DB_USER:-quizwala_user}" "${DB_NAME:-quizwala_db}" | gzip >"$FILE"
echo "Done. Restore: gunzip -c ${FILE} | docker exec -i quizwala-postgres psql -U ... -d ..."
