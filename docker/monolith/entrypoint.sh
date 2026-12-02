#!/usr/bin/env bash
# Modular-monolith entrypoint for k3s:
# 1. Generates nginx config (REAL_IP_FROM for cluster cloudflared/Ingress)
# 2. Ensures APP_KEY / Reverb keys exist (prefer Kubernetes Secret; fallback to local file/ephemeral)
# 3. Waits for PostgreSQL, runs idempotent migrations & bot seeds, caches Laravel config/routes
# 4. Starts PHP-FPM 8.3, Laravel Reverb (with health watchdog), and nginx together with clean signal handling
set -euo pipefail
cd /var/www/backend

export REAL_IP_FROM="${REAL_IP_FROM:-10.42.0.0/16}"
envsubst '${REAL_IP_FROM}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf

# Sync backend GAME_VERSION automatically from frontend/package.json (baked at build time)
if [ -z "${GAME_VERSION:-}" ] && [ -s /var/www/backend/.app-version ]; then
  export GAME_VERSION="$(cat /var/www/backend/.app-version)"
fi

KEYS="${SECRETS_DIR:-/var/lib/touge}/keys.env"
if [ -d "$(dirname "$KEYS")" ] && [ -w "$(dirname "$KEYS")" ]; then
  if [ ! -s "$KEYS" ]; then
    (
      umask 077
      {
        echo "GEN_APP_KEY=base64:$(head -c 32 /dev/urandom | base64)"
        echo "GEN_REVERB_APP_KEY=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')"
        echo "GEN_REVERB_APP_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
      } > "$KEYS"
    )
    echo "[entrypoint] generated fallback keys in $(dirname "$KEYS")"
  fi
  # shellcheck disable=SC1090
  . "$KEYS"
fi

if [ -z "${APP_KEY:-}" ]; then
  export APP_KEY="${GEN_APP_KEY:-base64:$(head -c 32 /dev/urandom | base64)}"
fi

if [ "${START_REVERB:-true}" = "true" ]; then
  export REVERB_APP_KEY="${REVERB_APP_KEY:-${GEN_REVERB_APP_KEY:-$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')}}"
  export REVERB_APP_SECRET="${REVERB_APP_SECRET:-${GEN_REVERB_APP_SECRET:-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}}"
fi

if [ "${DB_CONNECTION:-pgsql}" = "pgsql" ]; then
  echo "[entrypoint] waiting for postgres at ${DB_HOST}:${DB_PORT:-5432}..."
  for i in $(seq 1 60); do
    if pg_isready -h "$DB_HOST" -p "${DB_PORT:-5432}" -U "$DB_USERNAME" >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
fi

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  php artisan migrate --force
  php artisan db:seed --force
fi

php artisan config:cache >/dev/null
php artisan route:cache >/dev/null
chown -R www-data:www-data storage bootstrap/cache

PIDS=()
cleanup() {
  echo "[entrypoint] shutting down..."
  for pid in "${PIDS[@]}"; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  wait || true
}
trap cleanup TERM INT

# Start PHP-FPM in background (foreground mode so stdout/stderr reach pod logs)
php-fpm8.3 -F &
FPM_PID=$!
PIDS+=("$FPM_PID")

# Wait briefly for PHP-FPM to bind 127.0.0.1:9000
for i in $(seq 1 30); do
  if php -r 'exit(@fsockopen("127.0.0.1", 9000) ? 0 : 1);'; then
    break
  fi
  sleep 0.2
done

if [ "${START_REVERB:-true}" = "true" ]; then
  (
    while true; do
      php artisan reverb:start --host="${REVERB_SERVER_HOST:-127.0.0.1}" --port="${REVERB_SERVER_PORT:-8080}" &
      echo $! > /run/reverb.pid
      wait $! || true
      echo "[entrypoint] reverb exited, restarting in 1s"
      sleep 1
    done
  ) &
  PIDS+=("$!")

  (
    misses=0
    while sleep 10; do
      if curl -s -m 5 -o /dev/null "http://127.0.0.1:${REVERB_SERVER_PORT:-8080}/"; then
        misses=0
      else
        misses=$((misses + 1))
      fi
      if [ "$misses" -ge 3 ]; then
        echo "[entrypoint] reverb does not answer, restarting it"
        kill -9 "$(cat /run/reverb.pid)" 2>/dev/null || true
        misses=0
      fi
    done
  ) &
  PIDS+=("$!")
fi

nginx -g 'daemon off;' &
NGINX_PID=$!
PIDS+=("$NGINX_PID")

# Exit if either PHP-FPM or nginx exits so Kubernetes restarts the Pod
wait -n "$FPM_PID" "$NGINX_PID"
STATUS=$?
cleanup
exit "$STATUS"
