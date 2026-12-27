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

# Optional tooling. Playwright supplies Node and its matching Chromium only here.
FROM mcr.microsoft.com/playwright:v1.63.0-noble AS browser
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY docker/certs/ /usr/local/share/ca-certificates/extra/
RUN update-ca-certificates && apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      fonts-noto-cjk mesa-vulkan-drivers libvulkan1 libgl1-mesa-dri curl python3-pil \
 && rm -rf /var/lib/apt/lists/*
COPY --chmod=755 docker/dev/check-game.sh /usr/local/bin/check-game
WORKDIR /webgame-by-claude
ENV HOME=/tmp BUN_INSTALL_CACHE_DIR=/var/cache/bun CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=true
CMD ["check-game"]

# Optional authoring toolchain for the existing x86-64 modelling workstation.
FROM browser AS models
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      xz-utils python3 python3-numpy python3-opencv ffmpeg git \
      libglu1-mesa libegl-mesa0 libxkbcommon0 libsm6 libice6 libgomp1 fonts-noto-cjk-extra \
 && rm -rf /var/lib/apt/lists/*
# Check the published release digest before unpacking Blender.
RUN curl --retry 3 -fsSL https://download.blender.org/release/Blender5.2/blender-5.2.3-linux-x64.tar.xz -o /tmp/blender.tar.xz \
 && echo "78486c018b4443efe5e75ab54c290ed8c15abafd249b862c2c9ce2530a918eec  /tmp/blender.tar.xz" | sha256sum -c - \
 && mkdir /opt/blender && tar -xJf /tmp/blender.tar.xz --strip-components=1 -C /opt/blender \
 && rm /tmp/blender.tar.xz && ln -s /opt/blender/blender /usr/local/bin/blender
ENV BLENDER=/opt/blender/blender OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2
CMD ["blender", "--version"]

# The photo fitting tools use a separate Python ABI and package set from Blender.
# Only an explicit "docker compose run --build fit" needs these wheels.
FROM models AS fit
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends python3-venv \
 && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/fit
COPY tools/blender/fit/requirements.txt /opt/fit/requirements.txt
RUN /opt/fit/bin/python -m pip install --disable-pip-version-check --no-cache-dir --only-binary=:all: -r /opt/fit/requirements.txt
ENV FIT_HOME=/fit PY=/opt/fit/bin/python F=tools/blender/fit PYTHONDONTWRITEBYTECODE=1 NUMBA_NUM_THREADS=4
CMD ["/opt/fit/bin/python", "tools/blender/fit/selftest.py"]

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
