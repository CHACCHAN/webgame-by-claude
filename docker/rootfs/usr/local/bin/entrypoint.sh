#!/usr/bin/env bash
# Modular-monolith entrypoint for k3s (runs as non-root www-data, UID/GID 33):
# 1. Generates nginx site config into /tmp/nginx-default.conf (REAL_IP_FROM for cloudflared/Ingress)
# 2. Ensures APP_KEY / Reverb keys exist (prefer Kubernetes Secret; fallback to local file/ephemeral)
# 3. Waits for PostgreSQL (fails fast on timeout), runs idempotent migrations & bot seeds, caches Laravel config/routes
# 4. Starts PHP-FPM 8.3, Laravel Reverb (with health watchdog), and nginx (:8000) with clean signal handling
set -euo pipefail
cd /var/www/backend

export REAL_IP_FROM="${REAL_IP_FROM:-10.42.0.0/16}"
mkdir -p /tmp/nginx-client-body /tmp/nginx-proxy /tmp/nginx-fastcgi /tmp/nginx-uwsgi /tmp/nginx-scgi
envsubst '${REAL_IP_FROM}' < /etc/nginx/templates/default.conf.template > /tmp/nginx-default.conf

# Sync backend GAME_VERSION automatically from frontend/package.json (baked at build time)
if [ -z "${GAME_VERSION:-}" ] && [ -s /var/www/backend/.app-version ]; then
  export GAME_VERSION="$(cat /var/www/backend/.app-version)"
fi

KEYS="${SECRETS_DIR:-/var/lib/touge}/keys.env"
if [ -d "$(dirname "$KEYS")" ] && [ -w "$(dirname "$KEYS")" ]; then
  # The releases up to v3.5.0 ran as root and left a file only root can read; Kubernetes hands a volume's files over to
  # the pod's group (`fsGroup`) on some kinds of volume, not on `hostPath` ones. New keys are made then, once.
  if [ -e "$KEYS" ] && [ ! -r "$KEYS" ]; then
    mv -f "$KEYS" "$KEYS.unreadable" || true
    echo "[entrypoint] keys.env was not readable by UID $(id -u), moved aside" >&2
  fi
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
  if [ -r "$KEYS" ]; then
    # shellcheck disable=SC1090
    . "$KEYS"
  fi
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
  PG_READY=0
  for i in $(seq 1 60); do
    if pg_isready -h "$DB_HOST" -p "${DB_PORT:-5432}" -U "$DB_USERNAME" >/dev/null 2>&1; then
      PG_READY=1
      break
    fi
    sleep 1
  done
  if [ "$PG_READY" -ne 1 ]; then
    echo "[entrypoint] ERROR: postgres at ${DB_HOST}:${DB_PORT:-5432} did not become ready within 60s" >&2
    exit 1
  fi
fi

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  php artisan migrate --force
  php artisan db:seed --force
fi

php artisan config:cache >/dev/null
php artisan route:cache >/dev/null

REVERB_PID_FILE="/tmp/reverb.pid"
rm -f "$REVERB_PID_FILE"

FPM_PID=""
NGINX_PID=""
REVERB_SUPERVISOR_PID=""
REVERB_WATCHDOG_PID=""
CLEANED_UP=0

kill_reverb_pidfile() {
  local sig="${1:-TERM}"
  local rpid
  rpid="$(cat "$REVERB_PID_FILE" 2>/dev/null || true)"
  if [[ "$rpid" =~ ^[0-9]+$ ]] && kill -0 "$rpid" 2>/dev/null; then
    kill "-${sig}" "$rpid" 2>/dev/null || true
  fi
}

cleanup() {
  if [ "$CLEANED_UP" -eq 1 ]; then
    return
  fi
  CLEANED_UP=1
  echo "[entrypoint] shutting down..."

  for pid in "$REVERB_WATCHDOG_PID" "$REVERB_SUPERVISOR_PID"; do
    if [ -n "$pid" ]; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done

  kill_reverb_pidfile TERM

  for pid in "$NGINX_PID" "$FPM_PID"; do
    if [ -n "$pid" ]; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done

  # Give Reverb briefly to exit on SIGTERM, then force-kill if it hangs (known Reverb behavior)
  for _ in 1 2 3 4 5; do
    rpid="$(cat "$REVERB_PID_FILE" 2>/dev/null || true)"
    if ! [[ "$rpid" =~ ^[0-9]+$ ]] || ! kill -0 "$rpid" 2>/dev/null; then
      break
    fi
    sleep 0.2
  done
  kill_reverb_pidfile KILL

  for pid in "$REVERB_WATCHDOG_PID" "$REVERB_SUPERVISOR_PID" "$NGINX_PID" "$FPM_PID"; do
    if [ -n "$pid" ]; then
      wait "$pid" 2>/dev/null || true
    fi
  done
  rm -f "$REVERB_PID_FILE"
}
trap cleanup TERM INT EXIT

# Start PHP-FPM in foreground mode so stdout/stderr reach pod logs
php-fpm8.3 -F -y /etc/php/8.3/fpm/php-fpm.conf &
FPM_PID=$!

# Wait briefly for PHP-FPM to bind 127.0.0.1:9000
FPM_READY=0
for i in $(seq 1 30); do
  if ! kill -0 "$FPM_PID" 2>/dev/null; then
    echo "[entrypoint] ERROR: php-fpm exited prematurely" >&2
    exit 1
  fi
  if php -r 'exit(@fsockopen("127.0.0.1", 9000) ? 0 : 1);'; then
    FPM_READY=1
    break
  fi
  sleep 0.2
done
if [ "$FPM_READY" -ne 1 ]; then
  echo "[entrypoint] ERROR: php-fpm did not bind 127.0.0.1:9000 within 6s" >&2
  exit 1
fi

if [ "${START_REVERB:-true}" = "true" ]; then
  (
    CHILD_PID=""
    stop_supervisor() {
      if [ -n "$CHILD_PID" ]; then
        kill -TERM "$CHILD_PID" 2>/dev/null || true
      fi
      exit 0
    }
    trap stop_supervisor TERM INT

    while true; do
      # (a memory limit of its own, far over what it needs: it keeps what a socket does not read without any bound, and
      # at the pod's limit the API and nginx would go with it. This way it alone ends and is back in a second)
      php -d memory_limit="${REVERB_MEMORY_LIMIT:-512M}" artisan reverb:start --host="${REVERB_SERVER_HOST:-127.0.0.1}" --port="${REVERB_SERVER_PORT:-8080}" &
      CHILD_PID=$!
      echo "$CHILD_PID" > "$REVERB_PID_FILE"
      wait "$CHILD_PID" || true
      CHILD_PID=""
      echo "[entrypoint] reverb exited, restarting in 1s"
      sleep 1 &
      wait $! || true
    done
  ) &
  REVERB_SUPERVISOR_PID=$!

  (
    SLEEP_PID=""
    stop_watchdog() {
      if [ -n "$SLEEP_PID" ]; then
        kill -TERM "$SLEEP_PID" 2>/dev/null || true
      fi
      exit 0
    }
    trap stop_watchdog TERM INT

    misses=0
    while true; do
      sleep 10 &
      SLEEP_PID=$!
      wait "$SLEEP_PID" || break
      SLEEP_PID=""

      if curl -s -m 5 -o /dev/null "http://127.0.0.1:${REVERB_SERVER_PORT:-8080}/"; then
        misses=0
      else
        misses=$((misses + 1))
      fi
      if [ "$misses" -ge 3 ]; then
        rpid="$(cat "$REVERB_PID_FILE" 2>/dev/null || true)"
        if [[ "$rpid" =~ ^[0-9]+$ ]] && kill -0 "$rpid" 2>/dev/null; then
          echo "[entrypoint] reverb (pid ${rpid}) does not answer, restarting it"
          kill -9 "$rpid" 2>/dev/null || true
        else
          echo "[entrypoint] reverb does not answer (no live pid in ${REVERB_PID_FILE})"
        fi
        misses=0
      fi
    done
  ) &
  REVERB_WATCHDOG_PID=$!
fi

nginx -g 'daemon off;' &
NGINX_PID=$!

# Exit if either PHP-FPM or nginx exits so Kubernetes restarts the Pod
set +e
wait -n "$FPM_PID" "$NGINX_PID"
STATUS=$?
set -e
cleanup
exit "$STATUS"
