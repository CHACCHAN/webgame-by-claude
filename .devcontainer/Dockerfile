# Development container for TOUGE NOCTURNE (朧峠)
# Base: Official VS Code DevContainer image on Debian 13 (trixie) with `vscode` user.
# Includes: PHP 8.4 + Composer, Node.js 24, Blender 5.2.3 LTS, AMD GPU (Mesa/Vulkan/OpenGL),
# Google Chrome + Playwright, Python 3 (Pillow/OpenCV/NumPy), and CJK/Latin fonts.
FROM mcr.microsoft.com/devcontainers/base:2-trixie

ARG NODE_VERSION=24.22.2
ARG BLENDER_VERSION=5.2.3
ARG BLENDER_MAJOR_MINOR=5.2
ARG PLAYWRIGHT_VERSION=1.63.0
# Match the host's `render` group GID so /dev/dri/renderD* and /dev/kfd are accessible
# without root (ubuntu-dev host uses 990; override via RENDER_GID build arg / compose group_add).
ARG RENDER_GID=990

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    BLENDER=/usr/local/bin/blender \
    CHROME=/usr/bin/google-chrome \
    PW_MODULE=/opt/pw/node_modules/playwright-core

# 1. Core utilities, PHP (Laravel 13), PostgreSQL client, Python 3 (texture/carfit tools),
#    AMD GPU Mesa/Vulkan/OpenGL drivers, Blender runtime libs, fonts, and ffmpeg.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl wget unzip xz-utils gnupg jq ripgrep procps \
      postgresql-client ffmpeg \
      php-cli php-fpm php-pgsql php-sqlite3 \
      php-mbstring php-xml php-curl php-zip php-intl php-bcmath \
      python3 python3-pip python3-pil python3-numpy python3-opencv \
      mesa-vulkan-drivers libgl1-mesa-dri libegl-mesa0 libglx-mesa0 \
      libgl1 libglu1-mesa libegl1 libvulkan1 vulkan-tools mesa-utils ocl-icd-libopencl1 \
      libx11-6 libxext6 libxfixes3 libxi6 libxrender1 libxxf86vm1 libxkbcommon0 \
      libsm6 libice6 libgomp1 libfontconfig1 libfreetype6 \
      fonts-noto-cjk fonts-noto-cjk-extra fonts-dejavu-core fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

# 2. Composer 2
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# 3. Node.js 24 LTS (matches frontend toolchain & host Node version)
RUN curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz \
 && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
 && rm -f /tmp/node.tar.xz \
 && node --version && npm --version

# 4. Google Chrome Stable (/usr/bin/google-chrome) + playwright-core (/opt/pw)
#    for real-GPU WebGPU/WebGL2 verification (tools/gpu-errors.cjs, shots.cjs, perf-frame.cjs, etc.)
RUN curl -fsSL "https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb" -o /tmp/chrome.deb \
 && apt-get update \
 && apt-get install -y --no-install-recommends /tmp/chrome.deb \
 && rm -f /tmp/chrome.deb \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /opt/pw \
 && npm --prefix /opt/pw install --no-audit --no-fund "playwright-core@${PLAYWRIGHT_VERSION}" \
 && google-chrome --version

# 5. Blender 5.2.3 LTS (headless 3D model build & Cycles/EEVEE rendering)
RUN curl -fsSL "https://download.blender.org/release/Blender${BLENDER_MAJOR_MINOR}/blender-${BLENDER_VERSION}-linux-x64.tar.xz" -o /tmp/blender.tar.xz \
 && mkdir -p /opt/blender \
 && tar -xJf /tmp/blender.tar.xz -C /opt/blender --strip-components=1 \
 && ln -sf /opt/blender/blender /usr/local/bin/blender \
 && rm -f /tmp/blender.tar.xz \
 && blender --version

# 6. Configure GPU group membership (`video` + host-matching `render`) on the base image's `vscode` user
#    and prepare the project workspace directory.
RUN if getent group render >/dev/null 2>&1; then \
      groupmod -g "${RENDER_GID}" render; \
    else \
      groupadd -g "${RENDER_GID}" render; \
    fi \
 && usermod -aG video,render vscode \
 && mkdir -p /webgame-by-claude \
 && chown vscode:vscode /webgame-by-claude

WORKDIR /webgame-by-claude
USER vscode
