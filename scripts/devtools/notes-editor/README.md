# Dev-only редактор заметок

Эти файлы намеренно лежат **вне** `dev/` (в `scripts/devtools/notes-editor/`), чтобы `scripts/build_dist.sh`
(`cp -a dev/. dist/`) и Docker-сборка никогда не включили редактор в `dist/`,
`.deb` или packed Electron-приложение.

- `notes-editor.js` — панель markdown-инструментов, textarea, предпросмотр,
  сохранение через dev API, а также кнопки создания/копирования/скачивания/
  удаления заметок.
- `notes-editor.css` — стили кнопок и модального окна.

Сервер `scripts/dev-server.mjs` подставляет теги с атрибутом
`data-zqwy-dev-editor` только в HTML-ответы `/dev/modules/wiki/zqwy/...` и раздаёт эти
файлы по `/__dev/notes-editor.js` и `/__dev/notes-editor.css`.

## Кнопки

На странице заметки, в дереве и в превью на главной странице (`modules/wiki/zqwy`)
появляются четыре действия:

| Кнопка | Действие |
|---|---|
| ✎ Редактировать | открывает markdown с панелью инструментов и живым предпросмотром, сохраняет в исходный `.md` |
| ⧉ Копировать MD | копирует исходный markdown в буфер |
| ↓ Скачать .md | скачивает исходный `.md` как файл |
| 🗑 Удалить | с подтверждением удаляет RU-исходник и все существующие переводы, затем пересобирает страницы/граф/индекс |

Кнопка ＋ «Новая заметка» есть в шапке `modules/wiki/zqwy`: она запрашивает заголовок и
раздел (с datalist по существующим разделам) и создаёт `src/notes/ru/<раздел>/<slug>.md`.

Внутри модального окна также есть «Копировать MD», «Скачать .md» и «Удалить»;
горячие клавиши: `Ctrl+B/I/K`, `Ctrl+S` (сохранить/создать), `Ctrl+Z/Y`, `Esc`.

## API (только dev-сервер)

- `GET /__dev/api/note?slug=…&lang=…` → `{slug, relative, lang, fallback, path, title, date, modified, text}`
- `POST /__dev/api/note` → `{slug, relative, lang, text}` — запись в исходник;
  `date: YYYY-MM-DD` сохраняется при правке, `modified: YYYY-MM-DD` обновляется,
  а при создании новой заметки обе даты проставляются автоматически;
  наблюдатель за `src/notes/` (`scripts/lib/note-date-watcher.mjs`) делает то же
  для файлов, созданных или изменённых вне редактора
- `POST /__dev/api/preview` → `{text}` → `{html}` (общий `markdownToHtml`)
- `GET /__dev/api/sections` → `{sections: [...]}`
- `POST /__dev/api/note/create` → `{section, title, text}` — новый `.md`
- `POST /__dev/api/note/delete` → `{slug, relative}` — удаление всех исходников
- `GET /__dev/api/ping` → `{ok, writeEnabled}` — проверка, что сервер поднят

Успешная запись/создание/удаление возвращают `{ok: true, saved: true,
regenerated: true, status: "published", rebuild: {...}}`. Если пересборка
упала, исходник остаётся записанным, а ответ — `500` с `{ok: false, saved: true,
regenerated: false, status: "failed", error, rebuild}`: в `error` и
`rebuild.stage` указано, какой генератор не отработал. Пока сборка идёт,
параллельные сохранения ждут очереди и пересобирают самую свежую версию
исходников.

Запись и удаление защищены тремя условиями: сервер запущен с явным
`DEV_ALLOW_WRITE=1`, клиент локальный (`127.0.0.1`/`::1`), а в запросе есть
токен процесса. Токен генерируется при старте, подставляется в HTML только
локальному клиенту (`window.__ZQWY_DEV__`) и отправляется заголовком
`X-Zqwy-Dev-Token` (или `Authorization: Bearer …`). `DEV_WRITE_TOKEN` задаёт
стабильный токен вручную. Запросы без `Origin` не обходят проверку: без токена
они получают `401`, cross-origin и внешний адрес — `403`.

Пути проверяются по известным slug/relative и не выходят за
`src/notes/<en|et|de|myv|ru>`. Приватные `bio/job` заметки не редактируются и не
удаляются.

## Проверка после сборки

В `dist/` не должно быть ни одного из маркеров `data-zqwy-dev-editor`,
`/__dev/notes-editor`, `notes-editor.js`, `notes-editor.css`. `build_dist.sh`
делает такую проверку fail-closed.
