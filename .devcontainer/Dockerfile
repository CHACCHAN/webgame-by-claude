# Development container for TOUGE NOCTURNE (朧峠)
# Base: Official VS Code DevContainer image on Debian 13 (trixie) with `vscode` user.
# PHP, Composer, system Python image libs (PIL/numpy/cv2 for `python3 -I`), GPU drivers,
# fonts, and core utilities are installed here.
# Node.js, uv Python, Blender, Playwright + Chromium come from the agents
# devcontainer feature (see devcontainer.json).
FROM mcr.microsoft.com/devcontainers/base:2-trixie

# Match the host's `render` group GID so /dev/dri/renderD* and /dev/kfd are accessible
# without root (ubuntu-dev host uses 990; override via RENDER_GID build arg / compose group_add).
ARG RENDER_GID=990

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

# 1. Core utilities, PHP (Laravel 13), PostgreSQL client,
#    system Python image libraries (PIL/numpy/cv2 for `python3 -I` prop/texture scripts),
#    AMD GPU Mesa/Vulkan/OpenGL drivers, fonts, and ffmpeg.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl wget unzip xz-utils gnupg jq ripgrep procps \
      postgresql-client ffmpeg \
      python3 python3-pil python3-numpy python3-opencv \
      php-cli php-fpm php-pgsql php-sqlite3 \
      php-mbstring php-xml php-curl php-zip php-intl php-bcmath \
      mesa-vulkan-drivers libgl1-mesa-dri libegl-mesa0 libglx-mesa0 \
      libgl1 libglu1-mesa libegl1 libvulkan1 vulkan-tools mesa-utils ocl-icd-libopencl1 \
      libx11-6 libxext6 libxfixes3 libxi6 libxrender1 libxxf86vm1 libxkbcommon0 \
      libsm6 libice6 libgomp1 libfontconfig1 libfreetype6 \
      fonts-noto-cjk fonts-noto-cjk-extra fonts-dejavu-core fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

# 2. Composer 2
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# 3. Configure GPU group membership (`video` + host-matching `render`) on the base image's `vscode` user
#    and prepare the project workspace directory.
RUN if getent group render >/dev/null 2>&1; then \
      groupmod -g "${RENDER_GID}" render; \
    else \
      groupadd -g "${RENDER_GID}" render; \
    fi \
 && usermod -aG video,render vscode \
 && mkdir -p /webgame-by-claude /opt/chrome \
 && chown vscode:vscode /webgame-by-claude /opt/chrome

WORKDIR /webgame-by-claude
USER vscode
