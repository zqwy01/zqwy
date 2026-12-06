# `dev/modules/music/scripts/music.js` → `page/`

Страница каталога музыки: релизы, треки, три режима просмотра, лайтбокс
обложки, deep-link `?album=&track=` и синхронизация с глобальным плеером.

| Файл | Что внутри |
| --- | --- |
| `context.js` | состояние каталога, ключи `zqwy.music.view.v1` / `zqwy.player.album.v1`, ссылки на DOM |
| `utils.js` | `player()`, `assetUrl()`, `formatTime()`, `plural()` |
| `covers.js` | обложки каталога и буквенный фолбэк, если картинки нет; полноэкранный просмотрщик вынесен в `../shared/cover-lightbox.js` |
| `view.js` | режимы `list`/`cards`/`large`, fullscreen, collapsed, измерение ширины колонки |
| `catalog.js` | рендер релизов и треков, выбор альбома, play/pause, очередь, FLIP-анимация релизов и плавная смена панели треков |
| `init.js` | загрузка каталога и первичный рендер |
| `events.js` | обработчики кликов, лайтбокса, `hashchange`, `zqwy:playerstate` |

`assetUrl()` считает пути от `import.meta.url` этого модуля (`../../../../src/...`),
а не от `document.baseURI`. Это сохраняет корректные URL обложек и треков и при
SPA-переходах, и при прямом открытии `/modules/music/`, и на GitHub Pages с подпутью.
