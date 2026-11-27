# Артефакты сборки

Кроме этого README, каталог **не хранится в git** (см. `.gitignore`) и полностью
пересоздаётся упаковщиком. Единственный источник веб-сборки — `dist/`,
единственный источник версии — `dev/data/build-info.json`.

## Текущая структура

```text
artifacts/
  v<version>-b<build>-<commit>/
    payload-full/              копия dist/ (жёсткие ссылки, где возможно)
    payload-full.json          статистика payload
    electron/linux-x64/        временный проект electron-builder
    linux/*.deb                готовый пакет
    logs/*.log                 лог сборки
    manifest.json              версия, контрольные суммы, размеры
```

## Команды

```bash
npm run build         # 1) обновить dist/
npm run payload       # 2) только подготовить payload-full/
npm run package:deb   # 3) собрать .deb (payload + electron-builder)
```

Тот же вызов встроен в `Dockerfile` (стадия `package`), поэтому `.deb`
собирается при каждом `docker compose build` и попадает в образ как
`/app/artifacts/`. Скопировать его оттуда: `docker cp zqwy_web:/app/artifacts/ ./artifacts-from-image/`.

`package.mjs` открывает единую точку входа:

```bash
node scripts/package.mjs --target deb --profile full --arch x64
```

Профиль `full` кладёт в пакет все ~615 МБ, включая `src/tracks/` — музыка
доступна офлайн. Дубль треков в `game/src/tracks/` в пакет не попадает:
локальный сервер в `packaging/electron/main.js` перенаправляет такие запросы
на `src/tracks/`.

Профиль `lite` (заготовка для APK/CI) исключает треки; потребуется удалённый
URL для музыки.

## Важно

- `payload-*.json` показывает логический объём файлов: дубль треков считается
  дважды. Реально на диске `payload-full/` занимает ~615 МБ за счёт hardlink’ов.
- Не редактируйте файлы здесь вручную — следующая сборка их перезапишет.
- Ключи подписи (PFX/JKS/mobileprovision) не должны попадать в репозиторий и в этот каталог;
  они передаются через секреты CI.
- `payload-*/` и `electron/` — временные каталоги. Если нужно место, удалите
  весь подкаталог версии; `dist/` при этом не пострадает.
- `.deb` пока неподписан. Для apt-репозитория понадобится GPG-подпись `Release`.
- macOS `.dmg` и iOS собираются только на macOS; Windows `.exe` и Android `.apk`
  пока не реализованы — см. `scripts/package.mjs`.
