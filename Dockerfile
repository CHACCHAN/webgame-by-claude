# Unified modular-monolith production image for TOUGE NOCTURNE (朧峠)
# Single container for k3s: nginx (Vite SPA + /tts/ + /video/) + PHP-FPM 8.3 (Laravel 13) + Laravel Reverb.
# Also ships /usr/local/bin/tts-fetch.sh (for initContainer) and /usr/local/bin/backup-once.sh (for CronJob).

# Stage 1: build the game client (Vite + React + Three.js)
FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app
COPY docker/certs/ /certs/
COPY frontend/package.json frontend/package-lock.json ./
RUN (cat /certs/*.crt > /tmp/extra-ca.crt 2>/dev/null || true) \
 && NODE_EXTRA_CA_CERTS=/tmp/extra-ca.crt npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build \
 && node -p "require('./package.json').version" > /app/.app-version

# Stage 2: modular monolith runtime (nginx + PHP-FPM 8.3 + Laravel 13 + Reverb)
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    COMPOSER_ALLOW_SUPERUSER=1 \
    COMPOSER_NO_INTERACTION=1

# Optional extra CA certificates (for TLS-intercepting proxies): docker/certs/*.crt
COPY docker/certs/ /usr/local/share/ca-certificates/extra/

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl wget unzip git gettext-base \
      nginx \
      php8.3-fpm php8.3-cli php8.3-pgsql php8.3-sqlite3 php8.3-mbstring \
      php8.3-xml php8.3-curl php8.3-zip php8.3-intl php8.3-bcmath \
      postgresql-client \
 && update-ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && rm -f /etc/nginx/sites-enabled/default \
 && sed -i 's|^listen = .*|listen = 127.0.0.1:9000|; s|^;clear_env = no|clear_env = no|; s|^;catch_workers_output = yes|catch_workers_output = yes|' /etc/php/8.3/fpm/pool.d/www.conf \
 && sed -i 's|^;*error_log = .*|error_log = /proc/self/fd/2|' /etc/php/8.3/fpm/php-fpm.conf \
 && sed -i 's|^post_max_size = .*|post_max_size = 8M|' /etc/php/8.3/fpm/php.ini \
 && sed -i 's|^pm.max_children = .*|pm.max_children = 16|; s|^pm.start_servers = .*|pm.start_servers = 4|; s|^pm.min_spare_servers = .*|pm.min_spare_servers = 2|; s|^pm.max_spare_servers = .*|pm.max_spare_servers = 6|; s|^;pm.max_requests = .*|pm.max_requests = 2000|; s|^;request_terminate_timeout = .*|request_terminate_timeout = 30s|' /etc/php/8.3/fpm/pool.d/www.conf \
 && ln -sf /dev/stdout /var/log/nginx/access.log \
 && ln -sf /dev/stderr /var/log/nginx/error.log \
 && mkdir -p /run/php /var/lib/touge /usr/share/nginx/html/tts

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Backend (Laravel 13 + Reverb)
WORKDIR /var/www/backend
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist

COPY backend/ ./
RUN rm -f .env && touch .env \
 && composer dump-autoload --optimize --no-dev \
 && mkdir -p storage/framework/cache storage/framework/views storage/framework/sessions storage/logs storage/app/desk bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache

# Built frontend static assets + version marker (single source of truth from frontend/package.json)
COPY --from=frontend-build /app/dist /usr/share/nginx/html
COPY --from=frontend-build /app/.app-version /var/www/backend/.app-version

# Monolith nginx template, entrypoint, TTS fetcher (initContainer), and one-shot backup (CronJob)
COPY docker/monolith/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY docker/monolith/entrypoint.sh /usr/local/bin/entrypoint.sh
COPY docker/monolith/backup-once.sh /usr/local/bin/backup-once.sh
COPY docker/tts/fetch.sh /usr/local/bin/tts-fetch.sh
RUN chmod +x /usr/local/bin/entrypoint.sh /usr/local/bin/backup-once.sh /usr/local/bin/tts-fetch.sh

EXPOSE 80
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
