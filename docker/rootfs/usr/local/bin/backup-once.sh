#!/usr/bin/env bash
# One-shot backup for Kubernetes CronJob: dumps PostgreSQL + AI desk reports into /backups (31-day rolling).
set -euo pipefail

day=$(date +%d)
mkdir -p /backups

if pg_dump --no-owner --clean --if-exists --lock-wait-timeout=30000 | gzip > /backups/dump.part \
   && gzip -t /backups/dump.part \
   && [ "$(gzip -dc /backups/dump.part | head -c 64 | wc -c)" -gt 0 ]; then
  mv /backups/dump.part "/backups/touge-day${day}.sql.gz"
  echo "[backup] touge-day${day}.sql.gz $(date -u +%FT%TZ)"
else
  rm -f /backups/dump.part
  echo "[backup] pg_dump failed $(date -u +%FT%TZ)" >&2
  exit 1
fi

if [ -d /desk ] && [ -n "$(ls -A /desk 2>/dev/null)" ]; then
  if tar -czf /backups/desk.part -C /desk .; then
    mv /backups/desk.part "/backups/desk-day${day}.tar.gz"
    echo "[backup] desk-day${day}.tar.gz $(date -u +%FT%TZ)"
  else
    rm -f /backups/desk.part
    echo "[backup] desk archive failed $(date -u +%FT%TZ)" >&2
    exit 1
  fi
fi
