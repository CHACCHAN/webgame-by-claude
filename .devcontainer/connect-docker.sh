#!/bin/sh
# VS Code attaches as vscode after this runs. The shared socket keeps its host permissions.
set -eu
rm -f /run/docker-cli-ready
socket=/var/run/docker.sock
if [ ! -S "$socket" ]; then
  echo 'The devcontainer needs the host Docker socket at /var/run/docker.sock.' >&2
  exit 1
fi
gid=$(stat -c '%g' "$socket")
if ! getent group "$gid" >/dev/null; then groupadd --gid "$gid" docker-host; fi
usermod --append --groups "$gid" vscode
touch /run/docker-cli-ready
exec "$@"
