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
- после сохранения dev-сервер пересобирает хостовые `dev/wiki/zqwy/`,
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
3. **`build`** — `COPY dev`, `COPY src` (`scripts/`, включая упаковку, уже скопированы на стадии `test`), затем
   `npm run build && node scripts/verify_graph.mjs dist`.
4. **`runtime`** — `serve dist -l ${PORT} -n`, по умолчанию `PORT=3000`.

Весь `src/` копируется в образ: `src/notes` — источник заметок и графа,
`src/tracks` — аудио для плеера. Поэтому каталог музыки, граф, версия и поисковый
индекс пересоздаются при каждой сборке. `BUILD_NUMBER` можно передать снаружи
(без `--build-arg` переменная не задаётся и используется файл-счётчик
`scripts/.build-number`):

```bash
docker compose --profile static build --build-arg BUILD_NUMBER=42 zqwy_web
```

## `.dockerignore`

Исключает `.git`, `node_modules`, `dist`, `.cache`, `artifacts`,
`scripts/devtools`, логи и `.env*`. `scripts/devtools/` не должен попадать в
образ: редактор существует только в локальном dev-режиме и на GitHub Pages не
выкладывается.

## Полезное

Пересоздать статический контейнер после изменения `Dockerfile`:

```bash
docker compose --profile static up -d --build zqwy_web
```

Если включить bind-mount `./dist:/app/dist:ro`, сборка должна делаться на хосте
(`npm run build`), иначе контейнер будет отдавать устаревший `dist`. Каталог
`dist/` очищается, но не удаляется — иначе bind mount ломается.
