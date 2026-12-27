#!/usr/bin/env bash
# Single game instance. nginx owns the public port, Bun owns the API and all presence channels.
set -euo pipefail
cd /var/www/backend
export REAL_IP_FROM="${REAL_IP_FROM:-10.42.0.0/16}"
export HOST=127.0.0.1 PORT=8080 TRUST_PROXY=true DB_WAIT_SECONDS="${DB_WAIT_SECONDS:-60}"
export REALTIME_ENABLED="${REALTIME_ENABLED:-${START_REVERB:-true}}"
mkdir -p /tmp/nginx-{client-body,proxy,fastcgi,uwsgi,scgi}
envsubst '${REAL_IP_FROM}' < /etc/nginx/templates/default.conf.template >/tmp/nginx-default.conf
nginx -t

# Honour existing Secrets and the hex keys written by older versions. Never source a writable file.
random_hex() { od -An -N "$1" -tx1 /dev/urandom | tr -d ' \n'; }
key_dir="${SECRETS_DIR:-/var/lib/touge}"
stored_key() {
  local file
  for file in "$key_dir/realtime.env" "$key_dir/keys.env"; do
    if [[ -r "$file" ]]; then
      awk -F= -v field="$1" '$1 == field && $2 ~ /^[0-9a-fA-F]+$/ {print $2; exit}' "$file"
    fi
  done | head -n 1
}
if [[ "$REALTIME_ENABLED" != false ]]; then
  REALTIME_KEY="${REALTIME_KEY:-${REVERB_APP_KEY:-$(stored_key GEN_REVERB_APP_KEY)}}"
  REALTIME_SECRET="${REALTIME_SECRET:-${REVERB_APP_SECRET:-$(stored_key GEN_REVERB_APP_SECRET)}}"
  if [[ -z "$REALTIME_KEY" || -z "$REALTIME_SECRET" ]]; then
    key=$(random_hex 16)
    secret=$(random_hex 32)
    if [[ -w "$key_dir" ]]; then
      file=$(mktemp "$key_dir/.keys.XXXXXXXX")
      printf 'GEN_REVERB_APP_KEY=%s\nGEN_REVERB_APP_SECRET=%s\n' "$key" "$secret" >"$file"
      mv "$file" "$key_dir/realtime.env"
    else
      echo '[game] Using ephemeral socket keys.' >&2
    fi
    REALTIME_KEY="${REALTIME_KEY:-$key}"
    REALTIME_SECRET="${REALTIME_SECRET:-$secret}"
  fi
  export REALTIME_KEY REALTIME_SECRET
fi

if [[ "${RUN_MIGRATIONS:-true}" == true ]]; then
  bun run migrate
  bun run seed
fi

bun src/server.ts &
api=$!
nginx -g 'daemon off;' &
web=$!
shutdown() {
  trap - TERM INT
  kill -TERM "$web" "$api" 2>/dev/null || true
  wait "$web" "$api" 2>/dev/null || true
}
trap 'shutdown; exit 0' TERM INT
# Leave either process failure visible to Docker and Kubernetes.
wait -n "$api" "$web" || true
echo '[game] One of the servers exited unexpectedly.' >&2
shutdown
exit 1
