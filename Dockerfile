# syntax=docker/dockerfile:1
# Dev and production share this Bun version. No application tools in the editor container.
FROM oven/bun:1.4.5-debian AS bun
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=true
COPY docker/certs/ /certs/
RUN if ls /certs/*.crt >/dev/null 2>&1; then cp /certs/*.crt /usr/local/share/ca-certificates/ && update-ca-certificates; fi
ENTRYPOINT []

FROM bun AS development
WORKDIR /webgame-by-claude
COPY --chmod=755 docker/dev/prepare-data.sh /usr/local/bin/prepare-data
ENV BUN_INSTALL_CACHE_DIR=/var/cache/bun
USER bun
CMD ["bun", "--version"]

FROM bun AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --ignore-scripts
COPY frontend/index.html frontend/tsconfig.app.json frontend/vite.config.ts ./
COPY frontend/build/ ./build/
COPY frontend/src/ ./src/
COPY frontend/public/ ./public/
RUN bun --bun tsc -p tsconfig.app.json --noEmit && bun --bun vite build

# Generate the PostgreSQL client and preload Prisma's native migration engine.
# The final container can start without outbound network access.
FROM bun AS api-build
WORKDIR /var/www/backend
COPY backend/package.json backend/bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --production --omit=peer --frozen-lockfile --ignore-scripts
COPY backend/prisma.config.ts ./
COPY backend/prisma/ ./prisma/
COPY backend/src/database-url.ts ./src/
RUN bun run generate \
 && bun --bun prisma migrate diff --from-empty --to-schema prisma --script > /dev/null \
 && find node_modules -type f -name '*.map' -delete \
 && find node_modules/@prisma/client/runtime -name 'query_compiler_*' ! -name '*.postgresql.*' -delete
COPY backend/config/game.ts ./config/
COPY backend/src/ ./src/
COPY backend/resources/desk/ ./resources/desk/
COPY backend/database/seeders/data/bot_runs.json ./database/seeders/data/

# One non-root game container. The backup uses the same major client as PostgreSQL 16.
FROM ubuntu:24.04 AS runtime
ENV NODE_ENV=production CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=true HOME=/tmp
COPY docker/certs/ /usr/local/share/ca-certificates/extra/
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates curl wget gettext-base nginx postgresql-client-16 libstdc++6 \
 && update-ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && rm -f /etc/nginx/sites-enabled/default /etc/nginx/conf.d/default.conf \
 && ln -sf /dev/stdout /var/log/nginx/access.log \
 && ln -sf /dev/stderr /var/log/nginx/error.log \
 && mkdir -p /var/lib/touge /usr/share/nginx/html/tts /var/www/backend/storage/app/desk \
 && chown -R www-data:www-data /var/log/nginx /var/lib/nginx /var/lib/touge /var/www/backend/storage
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY docker/rootfs/etc/ /etc/
COPY --chmod=755 docker/rootfs/usr/local/bin/ /usr/local/bin/
WORKDIR /var/www/backend
COPY --from=api-build /var/www/backend/ ./
COPY frontend/package.json /var/www/frontend/package.json
COPY --from=frontend-build /build/frontend/dist/ /usr/share/nginx/html/
USER 33:33
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=4s --start-period=60s CMD curl -fsS http://127.0.0.1:8000/api/health >/dev/null || exit 1
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
