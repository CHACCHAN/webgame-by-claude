#!/usr/bin/env bash
# Run in the optional browser container. No calls to the development API or model providers.
set -euo pipefail
cd /webgame-by-claude
root=$PWD
out="$root/.devcontainer/data/browser"
export BASE_URL=http://127.0.0.1:4173 API_PROXY=http://127.0.0.1:8011
export PLAYWRIGHT_HTML_OUTPUT_DIR="$out/report"
unset TEST_WS_PORT TEST_KEY
api='' preview=''
cleanup() {
  for pid in "$preview" "$api"; do
    if [[ -n "$pid" ]]; then
      kill -TERM "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT
trap 'exit 130' INT TERM

install_deps() {
  (cd "$1" && bun install --frozen-lockfile --ignore-scripts)
}
ready() {
  for i in {1..90}; do
    if curl -fs "$1" -o /dev/null; then return; fi
    kill -0 "$2" 2>/dev/null || break
    sleep 1
  done
  echo "A test service did not become ready." >&2
  exit 1
}

install_deps frontend
install_deps e2e
(cd frontend && bun run build)
if [[ "${1:-}" == --gpu-errors ]]; then
  export API_PROXY=http://127.0.0.1:9
else
  install_deps backend
  (cd backend && bun run generate)
  (cd backend && TEST_API_PORT=8011 exec bun --no-env-file tests/stack.ts) &
  api=$!
  ready "$API_PROXY/api/health" "$api"
fi
(cd frontend && exec bun --no-env-file node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort) &
preview=$!
ready "$BASE_URL/" "$preview"

if [[ "${1:-}" == --gpu-errors ]]; then
  cd frontend
  export URL="$BASE_URL/" OUT="${OUT:-$out/gpu}"
  mkdir -p "$OUT"
  node tools/gpu-errors.cjs
else
  cd e2e
  ../frontend/node_modules/.bin/tsc -p tsconfig.json --noEmit
  node node_modules/@playwright/test/cli.js test --output "$out/test-results" "$@"
fi
