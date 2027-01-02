# syntax=docker.io/docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# Пайплайн: зависимости -> тесты -> сборка dist (включая граф заметок)
# -> проверка графа -> runtime.
# Стадия упаковки .deb временно закомментирована (ПАУЗА ниже): чтобы вернуть
# сборку пакета, снимите комментарии со стадии package и связанных строк.
# docker-compose.yaml собирает стадию server (только serve) и монтирует
# хостовый ./dist, который готовит сервис zqwy_build. Стадия runtime ниже
# остаётся для автономного образа: в ней dist собирается внутри образа.

FROM node:24-bookworm-slim AS deps

WORKDIR /src

# TiddlyWiki по умолчанию обновляется автоматически, но не чаще раза в сутки:
# новая версия подхватится при следующей сборке после проверки, а повторные
# сборки используют уже скачанный движок из /src/.cache. Чтобы зафиксировать
# версию, передайте --build-arg TIDDLYWIKI_VERSION=5.4.1; чтобы проверять
# обновления при каждой сборке — TIDDLYWIKI_CHECK_INTERVAL=0.
ARG TIDDLYWIKI_VERSION=latest
ARG TIDDLYWIKI_CHECK_INTERVAL=86400
ENV TIDDLYWIKI_VERSION=${TIDDLYWIKI_VERSION} \
    TIDDLYWIKI_CHECK_INTERVAL=${TIDDLYWIKI_CHECK_INTERVAL}

# electron-builder скачивает платформенные бинарники в эти кэши. Кэши не
# попадают в контекст (.dockerignore), но переиспользуются между слоями образа.
# npm_config_cache направляет npm в /root/.npm, который смонтирован как
# BuildKit cache mount: пакеты не скачиваются заново при инвалидации слоя.
ENV ELECTRON_CACHE=/src/.cache/electron \
    ELECTRON_BUILDER_CACHE=/src/.cache/electron-builder \
    npm_config_cache=/root/.npm

# .dockerignore исключает node_modules, dist, .git, .cache и artifacts, поэтому
# в контекст попадают только исходники. npm ci даёт воспроизводимый набор
# инструментов минификации и упаковки.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund --prefer-offline


FROM deps AS test

# Тесты чистого слоя данных графа (извлечение ссылок, series, TF-IDF) и
# переводов заметок. Падают -> сборка останавливается до генерации страниц.
# Переводы читают реальные .md-файлы, поэтому нужны только эти два дерева —
# весь остальной src/ (прежде всего tracks/) копируется уже на этапе build.
COPY scripts ./scripts
COPY src/notes ./src/notes
# npm test also loads the page modules used by the SoundClick status test.
COPY --link dev/modules/music/scripts/page ./dev/modules/music/scripts/page
# npm test включает scripts/lib/vendor-manifest.test.mjs, который сверяет
# контрольные суммы vendored-библиотек с dev/scripts/vendor/vendor-manifest.json.
COPY --link dev/scripts/vendor ./dev/scripts/vendor
RUN npm test


FROM test AS build

# Исходники сайта. src/ нужен целиком: src/notes — источник заметок и графа,
# src/tracks — каталог музыки. Новые файлы графа не игнорируются .gitignore.
# COPY --link позволяет BuildKit переиспользовать слои и копировать их
# параллельно, не пересобирая всю цепочку.
COPY --link dev ./dev
COPY --link src ./src
# scripts/verify_docs.mjs из npm run build проверяет README.md и package.json.
COPY --link README.md ./README.md

# BUILD_NUMBER можно передать снаружи, чтобы не менять счётчик в образе:
#   docker compose build --build-arg BUILD_NUMBER=42
# Без build-arg переменная остаётся unset: build_version.mjs увеличивает
# scripts/.build-number, как и при обычной локальной сборке. ARG доступен
# внутри RUN, поэтому отдельная ENV здесь не нужна.
ARG BUILD_NUMBER

# Параллельность сборки: минификация, ffprobe для каталога музыки и рендер
# обложек. 0 или пусто — по числу доступных ядер (nproc). Можно ограничить на
# слабой машине: --build-arg BUILD_JOBS=4.
ARG BUILD_JOBS=0
ENV BUILD_JOBS=${BUILD_JOBS}

# Кэш минификации по SHA-256 входных файлов. MINIFY_CACHE=0 отключает его,
# MINIFY_CACHE_MAX_AGE_DAYS ограничивает срок жизни записей.
ARG MINIFY_CACHE=1
ARG MINIFY_CACHE_MAX_AGE_DAYS=30
ENV MINIFY_CACHE=${MINIFY_CACHE} \
    MINIFY_CACHE_MAX_AGE_DAYS=${MINIFY_CACHE_MAX_AGE_DAYS}

# npm run build -> scripts/build_dist.sh:
#   (каталог музыки ∥ версия ∥ заметки) -> (TiddlyWiki ∥ граф ∥ индекс)
#   -> копирование dev/ в dist/ -> минификация (∥ по ядрам, с кэшем по SHA-256).
# build_dist.sh сам проверяет данные графа; здесь проверяем готовый dist.
# /src/.cache — cache mount для TiddlyWiki, минификации и electron-builder:
# скачанные движки и готовые минифицированные файлы переживают инвалидацию
# слоя, но не попадают в итоговый образ.
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=cache,target=/src/.cache \
    npm run build \
 && node scripts/verify_graph.mjs dist


# ---------------------------------------------------------------------------
# ПАУЗА: сборка .deb временно отключена. Ниже всё сохранено закомментированным —
# снимите '#' со стадии package, COPY --from=package и CMD с копированием, чтобы
# вернуть пакет в пайплайн.
# ---------------------------------------------------------------------------
# FROM build AS package
#
# # fpm собирает deb через системные `ar` и `xz`, которых нет в slim-образе.
# # Ставим их только сюда — в runtime образ они не попадут.
# RUN apt-get update \
#  && apt-get install -y --no-install-recommends binutils xz-utils \
#  && rm -rf /var/lib/apt/lists/*
#
# # Упаковка .deb — часть пайплана: падение на этом шаге ломает сборку образа.
# # scripts/packaging/package.mjs пишет результат в /src/artifacts/<id>/ и проверяет его
# # через dpkg-deb, поэтому дополнительно требуем наличия самого файла.
# RUN npm run package:deb \
#  && test -n "$(find /src/artifacts -name '*.deb' -print -quit)"
#
# # Нормализуем выход в фиксированный /out: в runtime не попадают временные
# # payload-/electron-каталоги, и имя файла не зависит от номера сборки.
# RUN mkdir -p /out \
#  && cp "$(find /src/artifacts -name '*.deb' -print -quit)" /out/ \
#  && cp "$(find /src/artifacts -name 'manifest.json' -print -quit)" /out/ \
#  && cd /out && sha256sum *.deb > SHA256SUMS


# Лёгкий runtime для docker-compose: только `serve`, без встроенного dist.
# Сборку dist делает сервис zqwy_build (bind-mount ./dist), поэтому образ
# не дублирует генерацию и стартует быстрее. Автономный образ собирается из
# стадии runtime ниже — она остаётся целью по умолчанию (`docker build .`).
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

# ПАУЗА: перенос готового пакета на хост тоже отключён.
# COPY --from=package /out/ /opt/zqwy-artifacts/
# RUN mkdir -p /app/artifacts

ENV PORT=3000
EXPOSE 3000

# Обычный запуск без .deb.
CMD ["sh", "-c", "serve dist -l ${PORT} -n"]
# ПАУЗА: чтобы вернуть копирование артефакта в смонтированный ./artifacts,
# замените CMD выше на строку ниже и раскомментируйте COPY/RUN над ней:
# CMD ["sh", "-c", "cp -f /opt/zqwy-artifacts/* /app/artifacts/ 2>/dev/null || true; exec serve dist -l ${PORT} -n"]
