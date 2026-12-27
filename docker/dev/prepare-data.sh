#!/bin/sh
# Only the directories owned by the app are initialized here. PostgreSQL owns
# its existing cluster, including all permissions below postgres/.
set -eu
umask 077
cd /data
if [ -L postgres ]; then echo "Expected a PostgreSQL directory." >&2; exit 1; fi
if [ -s postgres/PG_VERSION ] && [ "$(cat postgres/PG_VERSION)" != 16 ]; then
    echo 'Expected PostgreSQL 16. Back up and upgrade the cluster before using this stack.' >&2
    exit 1
fi
for dir in secrets api-modules web-modules e2e-modules bun-cache generated dist desk tts browser fit; do
    if [ -L "$dir" ]; then echo "Unexpected symlink in data directory: $dir" >&2; exit 1; fi
    mkdir -p "$dir"
    chown "$DEV_UID:$DEV_GID" "$dir"
done
for file in secrets/db-password secrets/realtime-key secrets/realtime-secret; do
    if [ -L "$file" ] || { [ -e "$file" ] && [ ! -f "$file" ]; }; then
        echo "Expected a regular credentials file." >&2
        exit 1
    fi
done
if [ ! -s secrets/db-password ]; then
    # Existing installations used the development role's name as its initial
    # password. A custom installation can provide its existing password file.
    if [ -s postgres/PG_VERSION ]; then
        printf '%s\n' "$DB_USERNAME" > secrets/db-password
    else
        bun -e 'console.log(crypto.randomUUID() + crypto.randomUUID())' > secrets/db-password
    fi
fi
for file in realtime-key realtime-secret; do
    if [ ! -s "secrets/$file" ]; then
        bun -e 'console.log(crypto.randomUUID().replaceAll("-", ""))' > "secrets/$file"
    fi
done
chmod 700 secrets
for file in secrets/db-password secrets/realtime-key secrets/realtime-secret; do
    test -f "$file" && test ! -L "$file" || exit 1
    chmod 600 "$file"
    chown "$DEV_UID:$DEV_GID" "$file"
done
