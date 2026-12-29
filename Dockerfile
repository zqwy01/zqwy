# syntax=docker.io/docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# Pipeline: dependencies -> tests -> dist build (including notes graph)
# -> graph verification -> runtime.
# The .deb packaging stage is temporarily commented out (PAUSE below): to restore
# package builds, uncomment the package stage and the related lines.
# docker-compose.yaml builds the server stage (serve only) and mounts the host's
# ./dist, which is prepared by the zqwy_build service. The runtime stage below
# remains for a standalone image: it builds dist inside the image.

FROM node:24-bookworm-slim AS deps

WORKDIR /src

# TiddlyWiki auto-updates by default, at most once per day: a new version is
# picked up on the next build after verification, while repeated builds reuse
# the engine already downloaded to /src/.cache. To pin a version, pass
# --build-arg TIDDLYWIKI_VERSION=5.4.1; to check for updates on every build,
# pass TIDDLYWIKI_CHECK_INTERVAL=0.
ARG TIDDLYWIKI_VERSION=latest
ARG TIDDLYWIKI_CHECK_INTERVAL=86400
ENV TIDDLYWIKI_VERSION=${TIDDLYWIKI_VERSION} \
    TIDDLYWIKI_CHECK_INTERVAL=${TIDDLYWIKI_CHECK_INTERVAL}

# electron-builder downloads platform binaries into these caches. The caches are
# excluded from the context (.dockerignore) but reused across image layers.
# npm_config_cache points npm at /root/.npm, mounted as a BuildKit cache mount:
# packages are not re-downloaded when the layer is invalidated.
ENV ELECTRON_CACHE=/src/.cache/electron \
    ELECTRON_BUILDER_CACHE=/src/.cache/electron-builder \
    npm_config_cache=/root/.npm

# .dockerignore excludes node_modules, dist, .git, .cache, and artifacts, so
# only sources enter the context. npm ci gives a reproducible set of minification
# and packaging tools.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund --prefer-offline


FROM deps AS test

# Tests for the pure graph data layer (link extraction, series, TF-IDF) and note
# translations. If they fail, the build stops before generating pages.
# The app repository contains no personal data: tests that need real .md notes
# from src/notes/ are automatically skipped without data.
COPY scripts ./scripts
# npm test includes scripts/lib/vendor-manifest.test.mjs (vendored library
# checksums) and imports from dev/modules/music/scripts/page/, so we copy all of
# dev/ rather than only vendor.
COPY --link dev ./dev
RUN npm test


FROM test AS build

# Site sources. Personal data (src/) lives in the separate "zqwy-data"
# repository and is not copied here: without it, the app builds with empty
# starter data. To build an image with your data, attach src/ via
# `scripts/with-data.sh --attach` before `docker build`.
# COPY --link lets BuildKit reuse and copy layers in parallel without rebuilding
# the whole chain.
COPY --link dev ./dev
# scripts/verify_docs.mjs, run by npm run build, checks README.md and package.json.
COPY --link README.md ./README.md

# BUILD_NUMBER can be passed from outside to avoid changing the counter in the
# image:
#   docker compose build --build-arg BUILD_NUMBER=42
# Without a build-arg the variable stays unset: build_version.mjs increments
# scripts/.build-number, as in a normal local build. ARG is available inside RUN,
# so no separate ENV is needed here.
ARG BUILD_NUMBER

# Build parallelism: minification, ffprobe for the music catalog, and cover
# rendering. 0 or empty means the number of available cores (nproc). Limit on a
# weak machine with: --build-arg BUILD_JOBS=4.
ARG BUILD_JOBS=0
ENV BUILD_JOBS=${BUILD_JOBS}

# Minification cache keyed by SHA-256 of input files. MINIFY_CACHE=0 disables it,
# MINIFY_CACHE_MAX_AGE_DAYS limits entry lifetime.
ARG MINIFY_CACHE=1
ARG MINIFY_CACHE_MAX_AGE_DAYS=30
ENV MINIFY_CACHE=${MINIFY_CACHE} \
    MINIFY_CACHE_MAX_AGE_DAYS=${MINIFY_CACHE_MAX_AGE_DAYS}

# npm run build -> scripts/build_dist.sh:
#   (music catalog ∥ version ∥ notes) -> (TiddlyWiki ∥ graph ∥ search index)
#   -> copy dev/ to dist/ -> minify (∥ across cores, SHA-256 cache).
# build_dist.sh verifies graph data itself; here we verify the final dist.
# /src/.cache is a cache mount for TiddlyWiki, minification, and electron-builder:
# downloaded engines and minified files survive layer invalidation but are not
# included in the final image.
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=cache,target=/src/.cache \
    npm run build \
  && if [ -d src/notes ]; then node scripts/verify_graph.mjs dist; fi


# ---------------------------------------------------------------------------
# PAUSE: .deb packaging is temporarily disabled. Everything below is kept
# commented out — remove '#' from the package stage, COPY --from=package, and
# the artifact-copying CMD to restore the package in the pipeline.
# ---------------------------------------------------------------------------
# FROM build AS package
#
# # fpm builds deb using system `ar` and `xz`, absent in the slim image.
# # Install them only here — they will not enter the runtime image.
# RUN apt-get update \
#  && apt-get install -y --no-install-recommends binutils xz-utils \
#  && rm -rf /var/lib/apt/lists/*
#
# # .deb packaging is part of the pipeline: failure here breaks the image build.
# # scripts/packaging/package.mjs writes the result to /src/artifacts/<id>/ and
# # checks it via dpkg-deb, so we additionally require the file to exist.
# RUN npm run package:deb \
#  && test -n "$(find /src/artifacts -name '*.deb' -print -quit)"
#
# # Normalize output to a fixed /out: no temporary payload-/electron- folders
# # enter runtime, and the filename does not depend on the build number.
# RUN mkdir -p /out \
#  && cp "$(find /src/artifacts -name '*.deb' -print -quit)" /out/ \
#  && cp "$(find /src/artifacts -name 'manifest.json' -print -quit)" /out/ \
#  && cd /out && sha256sum *.deb > SHA256SUMS


# Lightweight runtime for docker-compose: `serve` only, without a built-in dist.
# dist is built by the zqwy_build service (bind-mounted ./dist), so this image
# does not duplicate generation and starts faster. The standalone image is built
# from the runtime stage below — it remains the default target (`docker build .`).
FROM node:24-bookworm-slim AS server

WORKDIR /app

RUN --mount=type=cache,target=/root/.npm \
    npm install -g serve@14 --no-audit --no-fund

ENV PORT=3000
EXPOSE 3000

CMD ["sh", "-c", "serve dist -l ${PORT} -n"]


FROM node:24-bookworm-slim AS runtime

WORKDIR /app

RUN --mount=type=cache,target=/root/.npm \
    npm install -g serve@14 --no-audit --no-fund

COPY --link --from=build /src/dist ./dist

# PAUSE: copying the finished package to the host is also disabled.
# COPY --from=package /out/ /opt/zqwy-artifacts/
# RUN mkdir -p /app/artifacts

ENV PORT=3000
EXPOSE 3000

# Normal run without .deb.
CMD ["sh", "-c", "serve dist -l ${PORT} -n"]
# PAUSE: to restore copying the artifact into mounted ./artifacts, replace the
# CMD above with the line below and uncomment COPY/RUN above it:
# CMD ["sh", "-c", "cp -f /opt/zqwy-artifacts/* /app/artifacts/ 2>/dev/null || true; exec serve dist -l ${PORT} -n"]
