#!/usr/bin/env bash
set -euo pipefail

WORKSPACE_DIR="/webgame-by-claude"

# Mark workspace safe for git inside container
git config --global --add safe.directory "${WORKSPACE_DIR}"

# Install frontend dependencies if not already present
if [ ! -d "${WORKSPACE_DIR}/frontend/node_modules" ]; then
  echo "[postCreate] Installing frontend npm dependencies..."
  npm --prefix "${WORKSPACE_DIR}/frontend" ci --no-audit --no-fund
fi

# Install backend dependencies if not already present (never touch root .env)
if [ ! -d "${WORKSPACE_DIR}/backend/vendor" ]; then
  echo "[postCreate] Installing backend composer dependencies..."
  composer --working-dir="${WORKSPACE_DIR}/backend" install --no-interaction --prefer-dist
fi

echo "=== TOUGE NOCTURNE DevContainer Environment ==="
echo "User   : $(id)"
echo "Node   : $(node --version)"
echo "PHP    : $(php -v | head -n 1)"
echo "Blender: $(blender --version | head -n 1)"
echo "Chrome : $(google-chrome --version)"

echo "=== GPU Device Check ==="
if [ -d /dev/dri ]; then
  ls -la /dev/dri
else
  echo "[warn] /dev/dri is not present (on ubuntu-dev, a >=3 min cold VM shutdown is needed to recover Navi 10 / RX 5700 XT)."
fi
if [ -e /dev/kfd ]; then
  ls -la /dev/kfd
fi
