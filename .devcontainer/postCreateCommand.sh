#!/usr/bin/env bash
set -euo pipefail

WORKSPACE_DIR="/webgame-by-claude"
PW_MODULE="${PW_MODULE:-/opt/node/lib/node_modules/@playwright/cli/node_modules/playwright-core}"

# Mark workspace safe for git inside container.
# Note: .gitconfig may be bind-mounted from host by the my-assets feature,
# which makes `git config --global` fail with "Device or resource busy".
# safe.directory is also configured via GIT_CONFIG_* env vars in compose.yaml.
git config --global --add safe.directory "${WORKSPACE_DIR}" 2>/dev/null || true

# Resolve Playwright's Chromium binary dynamically into a stable symlink (/opt/chrome/chrome)
# so compose.yaml does not depend on a hardcoded `/opt/ms-playwright/chromium-<rev>` path.
CHROME_TARGET=""
if [ -d "${PW_MODULE}" ] && command -v node >/dev/null 2>&1; then
  CHROME_TARGET="$(PW_MODULE="${PW_MODULE}" node -e 'try { console.log(require(process.env.PW_MODULE).chromium.executablePath()); } catch {}' 2>/dev/null || true)"
fi
if [ -z "${CHROME_TARGET}" ] || [ ! -x "${CHROME_TARGET}" ]; then
  CHROME_TARGET="$(ls -d /opt/ms-playwright/chromium-*/chrome-linux64/chrome 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [ -n "${CHROME_TARGET}" ] && [ -x "${CHROME_TARGET}" ]; then
  mkdir -p /opt/chrome
  ln -sfn "${CHROME_TARGET}" /opt/chrome/chrome
else
  echo "[postCreate] [warn] Playwright Chromium binary not found; /opt/chrome/chrome symlink skipped."
fi

# Install frontend and backend dependencies in parallel when absent
INSTALL_PIDS=()
if [ ! -d "${WORKSPACE_DIR}/frontend/node_modules" ]; then
  echo "[postCreate] Installing frontend npm dependencies..."
  npm --prefix "${WORKSPACE_DIR}/frontend" ci --no-audit --no-fund &
  INSTALL_PIDS+=($!)
fi
if [ ! -d "${WORKSPACE_DIR}/backend/vendor" ]; then
  echo "[postCreate] Installing backend composer dependencies..."
  composer --working-dir="${WORKSPACE_DIR}/backend" install --no-interaction --prefer-dist &
  INSTALL_PIDS+=($!)
fi
if [ "${#INSTALL_PIDS[@]}" -gt 0 ]; then
  for pid in "${INSTALL_PIDS[@]}"; do
    wait "$pid"
  done
fi

echo "=== TOUGE NOCTURNE DevContainer Environment ==="
echo "User   : $(id)"
echo "Node   : $(node --version 2>/dev/null || echo 'not found')"
echo "PHP    : $(php -v | head -n 1)"
echo "Blender: $(${BLENDER:-blender} --version 2>/dev/null | head -n 1 || echo 'not found')"
echo "Python : $(python3 --version 2>/dev/null || echo 'not found')"
echo "Py(-I) : $(/usr/bin/python3 -I -c 'import PIL, numpy, cv2; print("PIL/numpy/cv2 ok")' 2>/dev/null || echo 'missing')"
echo "PW     : $(test -f "${PW_MODULE}/package.json" && echo "installed (${PW_MODULE})" || echo 'not found')"
echo "Chrome : $(/opt/chrome/chrome --version 2>/dev/null || echo 'not found')"

echo "=== GPU Device Check ==="
if [ -d /dev/dri ]; then
  ls -la /dev/dri
else
  echo "[warn] /dev/dri is not present (on ubuntu-dev, a >=3 min cold VM shutdown is needed to recover Navi 10 / RX 5700 XT)."
fi
if [ -e /dev/kfd ]; then
  ls -la /dev/kfd
fi
