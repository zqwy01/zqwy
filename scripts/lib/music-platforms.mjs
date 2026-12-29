/* Загружает персональные адреса музыкальных площадок из dev/data/music-platforms.json.
 * Файл принадлежит репозиторию данных; в чистом приложении он содержит пустые
 * карты, поэтому один и тот же код работает в обеих репозиториях.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setBandcampConfig } from "../../dev/modules/music/scripts/page/bandcamp.mjs";
import { setSoundclickConfig } from "../../dev/modules/music/scripts/page/soundclick.mjs";

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MUSIC_PLATFORMS_FILE = path.join(PROJECT, "dev", "data", "music-platforms.json");

export function loadMusicPlatforms(file = MUSIC_PLATFORMS_FILE) {
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch {
    config = {};
  }
  setBandcampConfig(config.bandcamp);
  setSoundclickConfig(config.soundclick);
  return config;
}
