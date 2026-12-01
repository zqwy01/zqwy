# syntax=docker/dockerfile:1

# Пайплайн: зависимости -> тесты -> сборка dist (включая граф заметок)
# -> проверка графа -> runtime.
# Стадия упаковки .deb временно закомментирована (ПАУЗА ниже): чтобы вернуть
# сборку пакета, снимите комментарии со стадии package и связанных строк.
# dist, собранный в образе, отдаётся по умолчанию; bind-mount ./dist в
# docker-compose.yaml можно включить, если нужна хостовая сборка.

FROM node:24-bookworm-slim AS deps

WORKDIR /src

# electron-builder скачивает платформенные бинарники в эти кэши. Кэши не
# попадают в контекст (.dockerignore), но переиспользуются между слоями образа.
ENV ELECTRON_CACHE=/src/.cache/electron \
    ELECTRON_BUILDER_CACHE=/src/.cache/electron-builder

# .dockerignore исключает node_modules, dist, .git, .cache и artifacts, поэтому
# в контекст попадают только исходники. npm ci даёт воспроизводимый набор
# инструментов минификации и упаковки.
COPY package.json package-lock.json ./
RUN npm ci


FROM deps AS test

# Тесты чистого слоя данных графа (извлечение ссылок, series, TF-IDF) и
# переводов заметок. Падают -> сборка останавливается до генерации страниц.
# Переводы читают реальные .md-файлы, поэтому нужны только эти два дерева —
# весь остальной src/ (прежде всего tracks/) копируется уже на этапе build.
COPY scripts ./scripts
COPY src/notes ./src/notes
RUN npm test


FROM test AS build

# Исходники сайта. src/ нужен целиком: src/notes — источник заметок и графа,
# src/tracks — каталог музыки. Новые файлы графа не игнорируются .gitignore.
COPY dev ./dev
COPY src ./src

# BUILD_NUMBER можно передать снаружи, чтобы не менять счётчик в образе:
#   docker compose build --build-arg BUILD_NUMBER=42
# Без build-arg переменная остаётся unset: build_version.mjs увеличивает
# scripts/.build-number, как и при обычной локальной сборке. ARG доступен
# внутри RUN, поэтому отдельная ENV здесь не нужна.
ARG BUILD_NUMBER

# npm run build -> scripts/build_dist.sh:
#   каталог музыки -> заметки + dev/data/note-graph.json -> версия ->
#   поисковый индекс -> копирование dev/ в dist/ -> минификация.
# build_dist.sh сам проверяет данные графа; здесь проверяем готовый dist.
RUN npm run build \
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


FROM node:24-bookworm-slim AS runtime

WORKDIR /app

RUN npm install -g serve@14

COPY --from=build /src/dist ./dist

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
