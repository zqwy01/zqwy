# Docker

Кратко о том, как в проекте собирается и запускается сайт.

## Два режима в `docker-compose.yaml`

### 1. Локальный режим с редактором (по умолчанию)

```bash
docker compose up
# http://localhost:3001/dev/wiki/zqwy/
```

Сервис `zqwy_dev` запускает `node scripts/dev-server.mjs` в образе
`node:24-bookworm-slim`. Корень проекта смонтирован в `/workspace`, поэтому:

- правки через ✎ «Редактировать» попадают прямо в хост-файлы
  `src/notes/<en|et|de|ru>/...`;
- после сохранения dev-сервер пересобирает хостовые `dev/modules/wiki/zqwy/`,
  `dev/data/note-graph.json` и поисковый индекс;
- `npm ci` и `npm run build` не нужны — dev-сервер использует только Node.

Контейнер работает от `UID:GID` хоста, чтобы новые файлы не были root-овыми.

### 2. Статическая собранная версия (как на GitHub Pages)

```bash
docker compose --profile static up zqwy_web
# http://localhost:3000/
```

Сервис `zqwy_web` включён в профиль `static` и сам по себе не стартует. Он
собирает `Dockerfile` и отдаёт `dist/` через `serve`. Редактора в нём нет.

## `Dockerfile` (multi-stage) — только для статического режима

1. **`deps`** — `npm ci` с `package.json` и `package-lock.json`.
2. **`test`** — `npm test` (чистый слой данных заметок и графа).
3. **`build`** — `COPY --link dev`, `COPY --link src` (`scripts/`, включая
   упаковку, уже скопированы на стадии `test`), затем `npm run build &&
   node scripts/verify_graph.mjs dist`. Внутри генераторы работают параллельно:
   каталог музыки и версия — вместе с заметками, затем TiddlyWiki, граф и
   поисковый индекс — одновременно.
4. **`runtime`** — `serve dist -l ${PORT} -n`, по умолчанию `PORT=3000`.

Весь `src/` копируется в образ: `src/notes` — источник заметок и графа,
`src/tracks` — аудио для плеера. Поэтому каталог музыки, граф, версия и поисковый
индекс пересоздаются при каждой сборке. `BUILD_NUMBER` можно передать снаружи
(без `--build-arg` переменная не задаётся и используется файл-счётчик
`scripts/.build-number`):

```bash
docker compose --profile static build --build-arg BUILD_NUMBER=42 zqwy_web
```

## Ускорение сборки: BuildKit, кэши, параллельность

Статический образ собирается через **BuildKit**. Buildx установлен как
пользовательский плагин Docker CLI:

- `~/.docker/cli-plugins/docker-buildx` — buildx `v0.39.1`;
- BuildKit демона — `v0.32.2`;
- после установки плагина `docker build` использует buildx, а не legacy builder.

Проверка:

```bash
docker buildx version
docker buildx ls
```

Legacy builder отправлял в демон весь контекст (~655 МБ, включая `src/tracks`)
на каждую сборку. BuildKit передаёт только изменившиеся файлы: при попадании в
кэш это ~150 КБ вместо 655 МБ.

### Кэши Dockerfile

- `RUN --mount=type=cache,target=/root/.npm` — npm-кэш для `npm ci` и
  `npm install -g serve`;
- `RUN --mount=type=cache,target=/src/.cache` — TiddlyWiki, кэш минификации и
  кэши electron-builder;
- `COPY --link` — переиспользование слоёв и параллельное копирование;
- `npm ci --no-audit --no-fund --prefer-offline` — меньше сетевых запросов.

Cache mounts не попадают в итоговый образ. Их можно очистить командой
`docker builder prune` или ежедневным скриптом (ниже).

Если плагин buildx потеряется (переустановка Docker CLI), его можно поставить
локально без sudo:

```bash
mkdir -p ~/.docker/cli-plugins
curl -fsSL -o ~/.docker/cli-plugins/docker-buildx \
  https://github.com/docker/buildx/releases/download/v0.39.1/buildx-v0.39.1.linux-amd64
chmod +x ~/.docker/cli-plugins/docker-buildx
docker buildx version
```

### TiddlyWiki: новая версия подхватывается автоматически

По умолчанию `TIDDLYWIKI_VERSION=latest`. Проверка npm выполняется **не чаще
раза в 24 часа** (`TIDDLYWIKI_CHECK_INTERVAL=86400`). Это значит:

- новая версия TiddlyWiki подхватится при первой сборке после истечения
  интервала;
- повторные обычные сборки в течение суток не ходят в сеть и используют движок
  из `/src/.cache/tiddlywiki`;
- если сети нет, используется уже скачанная версия.

`--no-cache` отключает и cache mounts, поэтому в этом режиме отметка о проверке
не переиспользуется и TiddlyWiki скачивается заново при каждой такой сборке.

Проверить обновление принудительно:

```bash
docker compose --profile static build \
  --build-arg TIDDLYWIKI_CHECK_INTERVAL=0 zqwy_web
```

Зафиксировать конкретную версию (воспроизводимая сборка):

```bash
docker compose --profile static build \
  --build-arg TIDDLYWIKI_VERSION=5.4.1 zqwy_web
```

### Параллельная сборка

`scripts/build_dist.sh` запускает независимые генераторы параллельно:

```
каталог музыки ─┬─ параллельно с заметками
версия сборки ──┘
заметки → TiddlyWiki ─┐
        → граф       ─┼─ параллельно
        → индекс     ─┘
минификация: xargs -P BUILD_JOBS
```

`BUILD_JOBS=0` (по умолчанию) означает «по числу доступных ядер»; на этой
машине это 16 процессов terser/clean-css. Ограничить на слабой машине:

```bash
BUILD_JOBS=4 docker compose --profile static build zqwy_web
# или
docker compose --profile static build --build-arg BUILD_JOBS=4 zqwy_web
```

### Кэш минификации по хэшу файлов

Минификация (`terser`, `clean-css`, `html-minifier-terser`) кэшируется в
`.cache/minify/<подпись>/<js|css|html>/<sha256>.<ext>`. Ключ — SHA-256
содержимого конкретного файла, поэтому:

- изменился один JS/CSS/HTML — пересобирается только он;
- остальные файлы берутся из кэша (`КЭШ JS: scripts/menu.js` в логе);
- подпись кэша включает `package-lock.json`, версию Node и
  `MINIFY_CACHE_VERSION`, поэтому после обновления минификаторов старые
  результаты не используются;
- записи, не использовавшиеся 30 дней, удаляются автоматически.

В Docker `.cache` смонтирован как BuildKit cache mount: кэш переживает
пересборку слоя при обычной сборке, но не попадает в образ. `--no-cache`
отключает и cache mounts, поэтому там кэш минификации не используется.
Отключить или изменить срок хранения:

```bash
MINIFY_CACHE=0 docker compose --profile static build zqwy_web
MINIFY_CACHE_MAX_AGE_DAYS=90 docker compose --profile static build zqwy_web
```

## Ежедневная уборка Docker

Скрипт `scripts/docker-cleanup.sh`:

- удаляет dangling-образы (`<none>:<none>`);
- удаляет старые образы проекта (`zqwy*`), которые не использует ни один
  контейнер, старше 24 часов;
- чистит build cache старше 7 дней.

Образы других проектов и базовые образы (`node:24-bookworm-slim`) не
затрагиваются. Образы, используемые контейнерами (включая остановленные), тоже
сохраняются.

Ручной запуск и проверка без удаления:

```bash
scripts/docker-cleanup.sh
ZQWY_DRY_RUN=1 scripts/docker-cleanup.sh
```

Настройки:

| Переменная | По умолчанию | Смысл |
|---|---:|---|
| `ZQWY_IMAGE_PREFIX` | `zqwy` | префикс имён образов проекта |
| `ZQWY_IMAGE_MAX_AGE_HOURS` | `24` | возраст образа для удаления |
| `ZQWY_BUILD_CACHE_MAX_AGE_HOURS` | `168` | возраст build cache; `0` — не чистить |
| `ZQWY_DRY_RUN` | `0` | `1` — только показать действия |

Уборка запускается cron-задачей пользователя раз в сутки (04:17) и пишет лог в
`~/.local/state/zqwy/docker-cleanup.log`. Проверить:

```bash
crontab -l | grep docker-cleanup
tail -n 50 ~/.local/state/zqwy/docker-cleanup.log
```

## `.dockerignore`

Исключает `.git`, `node_modules`, `dist`, `.cache`, `artifacts`,
`scripts/devtools`, логи и `.env*`. `scripts/devtools/` не должен попадать в
образ: редактор существует только в локальном dev-режиме и на GitHub Pages не
выкладывается.

`src/tracks` (~560 МБ) сознательно остаётся в контексте: это конечная сборка со
всем аудио, и так удобнее собирать одним `docker compose build`. На тёплых
сборках BuildKit не передаёт эти файлы повторно.

## Полезное

Пересоздать статический контейнер после изменения `Dockerfile`:

```bash
docker compose --profile static up -d --build zqwy_web
```

Если включить bind-mount `./dist:/app/dist:ro`, сборка должна делаться на хосте
(`npm run build`), иначе контейнер будет отдавать устаревший `dist`. Каталог
`dist/` очищается, но не удаляется — иначе bind mount ломается.
