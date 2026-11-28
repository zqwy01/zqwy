# Dev-only редактор заметок

Эти файлы намеренно лежат **вне** `dev/`, чтобы `scripts/build_dist.sh`
(`cp -a dev/. dist/`) и Docker-сборка никогда не включили редактор в `dist/`,
`.deb` или packed Electron-приложение.

- `notes-editor.js` — панель markdown-инструментов, textarea, предпросмотр,
  сохранение через dev API.
- `notes-editor.css` — стили кнопки и модального окна.

Сервер `scripts/dev-server.mjs` подставляет теги с атрибутом
`data-zqwy-dev-editor` только в HTML-ответы `/dev/wiki/zqwy/...` и раздаёт эти
файлы по `/__dev/notes-editor.js` и `/__dev/notes-editor.css`.

Проверка после сборки: в `dist/` не должно быть ни одного из маркеров
`data-zqwy-dev-editor`, `/__dev/notes-editor`, `notes-editor.js`,
`notes-editor.css`. `build_dist.sh` делает такую проверку fail-closed.
