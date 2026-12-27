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

# Unified modular-monolith production image for TOUGE NOCTURNE (朧峠)
# Single non-root container (www-data, UID/GID 33) for k3s:
#   nginx (:8000, Vite SPA + /models/ + /audio/ + /textures/ + /img/ + /tts/ + /video/)
#   + PHP-FPM 8.3 (:9000, Laravel 13) + Laravel Reverb (:8080).
# Also ships /usr/local/bin/tts-fetch.sh (initContainer) and /usr/local/bin/backup-once.sh (CronJob).

# Stage 1: build the game client (Vite + React + Three.js)
FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app
COPY docker/certs/ /certs/
COPY frontend/package.json frontend/package-lock.json ./
RUN (cat /certs/*.crt > /tmp/extra-ca.crt 2>/dev/null || true) \
 && NODE_EXTRA_CA_CERTS=/tmp/extra-ca.crt npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx tsc -p tsconfig.app.json --noEmit \
 && npx vite build \
 && node -p "require('./package.json').version" > /app/.app-version

# Stage 2: install production PHP dependencies (keeps git/unzip/composer out of runtime)
FROM composer:2 AS backend-deps
WORKDIR /app
ENV COMPOSER_ALLOW_SUPERUSER=1 \
    COMPOSER_NO_INTERACTION=1
COPY docker/certs/ /certs/
RUN if ls /certs/*.crt >/dev/null 2>&1; then \
      cp /certs/*.crt /usr/local/share/ca-certificates/ && update-ca-certificates; \
    fi
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --ignore-platform-reqs
COPY backend/ ./
RUN composer dump-autoload --optimize --no-dev --no-scripts

# Stage 3: non-root modular monolith runtime (nginx + PHP-FPM 8.3 + Laravel 13 + Reverb)
FROM ubuntu:24.04 AS runtime

ENV DEBIAN_FRONTEND=noninteractive

# Optional extra CA certificates (for TLS-intercepting proxies): docker/certs/*.crt
COPY docker/certs/ /usr/local/share/ca-certificates/extra/

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl wget gettext-base \
      nginx \
      php8.3-fpm php8.3-cli php8.3-pgsql php8.3-sqlite3 php8.3-mbstring \
      php8.3-xml php8.3-curl php8.3-zip php8.3-intl php8.3-bcmath php8.3-opcache \
      postgresql-client \
 && update-ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && rm -f /etc/nginx/sites-enabled/default /etc/nginx/conf.d/default.conf /etc/php/8.3/fpm/pool.d/www.conf \
 && sed -i '/^}$/i \    model/gltf-binary                                glb;' /etc/nginx/mime.types \
 && ln -sf /dev/stdout /var/log/nginx/access.log \
 && ln -sf /dev/stderr /var/log/nginx/error.log \
 && mkdir -p /var/lib/touge /usr/share/nginx/html/tts /var/www/backend \
 && chown -R www-data:www-data /var/log/nginx /var/lib/nginx

# Overlay container runtime configs & scripts (mirroring target filesystem layout)
COPY docker/rootfs/etc/ /etc/
COPY --chmod=0755 docker/rootfs/usr/local/bin/ /usr/local/bin/
RUN ln -sf /etc/php/8.3/fpm/conf.d/99-touge.ini /etc/php/8.3/cli/conf.d/99-touge.ini

# Backend (Laravel 13 + Reverb)
WORKDIR /var/www/backend
COPY backend/ ./
COPY --from=backend-deps /app/vendor ./vendor

# Built frontend static assets + version marker (single source of truth from frontend/package.json)
COPY --from=frontend-build /app/dist /usr/share/nginx/html
COPY --from=frontend-build /app/.app-version /var/www/backend/.app-version

RUN rm -f .env && touch .env \
 && mkdir -p storage/framework/cache storage/framework/views storage/framework/sessions storage/logs storage/app/desk bootstrap/cache \
 && php artisan package:discover --ansi \
 && chown -R www-data:www-data /var/www/backend/storage /var/www/backend/bootstrap/cache /var/lib/touge \
 && chown www-data:www-data /var/www/backend/.env

USER www-data
EXPOSE 8000
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
