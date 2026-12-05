#!/usr/bin/env bash
set -euo pipefail
export COMPOSE_PROGRESS=plain

cd /opt/san_industry_pharm
exec 9>/run/lock/sanindustrypharm-update.lock
flock -n 9 || exit 0

git fetch --quiet origin main
target=$(git rev-parse FETCH_HEAD)
deployed=$(cat /var/lib/sanindustrypharm/deployed-commit 2>/dev/null || true)
if [[ "$target" == "$deployed" ]]; then
    exit 0
fi

git reset --hard "$target"
docker run --rm -v "$PWD:/app" -w /app node:20-bookworm-slim sh -c 'npm ci && npm run build'
docker compose --env-file .env -f deploy/docker-compose.prod.yml -p sanindustrypharm up -d --build --wait
curl --fail --silent --show-error http://127.0.0.1:4200/api/health >/dev/null
mkdir -p /var/lib/sanindustrypharm
printf '%s\n' "$target" > /var/lib/sanindustrypharm/deployed-commit

