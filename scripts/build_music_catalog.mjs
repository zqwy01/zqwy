#!/usr/bin/env node
/*
 * Собирает каталог музыки для плеера.
 *
 * Источник: src/tracks/<релиз>/... (аудиофайлы в любой вложенности).
 * Результат: dev/data/music-catalog.json — единственный файл, который
 * читает страница /modules/music/. Пути внутри JSON хранятся от корня сайта
 * (src/tracks/...), а страница добавляет к ним префикс до корня сайта.
 * Для каждого трека сохраняется карта formats ({opus, mp3, wav, flac})
 * с путями ко всем реально существующим версиям файла и заранее посчитанная
 * длительность (секунды) той версии, которую выберет плеер. Поэтому подпись
 * в .music-track-duration совпадает с реальным воспроизведением и показывается
 * сразу, без пересчёта при клике.
 *
 * Аудиофайлы не изменяются: Ogg/Opus-парсер и ffprobe только читают метаданные.
 * Запускается автоматически из scripts/build_dist.sh и вручную:
 *   node scripts/build_music_catalog.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { writeFileSafe } from "./lib/write-file-smb-safe.mjs";
import { mapLimit, resolveJobs } from "./lib/parallel.mjs";

const execFileAsync = promisify(execFile);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const TRACKS_DIR = path.join(PROJECT, "src", "tracks");
const COVERS_DIR = path.join(PROJECT, "src", "covers");
const OUT_FILE = path.join(PROJECT, "dev", "data", "music-catalog.json");

const AUDIO_EXT = new Set([".opus", ".ogg", ".mp3", ".wav", ".flac", ".m4a", ".aac"]);
const COVER_EXT = [".webp", ".png", ".jpg", ".jpeg", ".avif", ".gif"];

// Порядок, в котором плеер выбирает формат, если в настройках выбранный файл
// отсутствует. opus — основной архив сайта, остальные форматы подключаются,
// как только появляются рядом с opus-файлом.
const FORMAT_PRIORITY = [".opus", ".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac"];

// Служебные каталоги внутри коллекции: в них лежат рабочие материалы
// (рендеры, лупы, автосохранения), а не готовые треки.
const SKIP_DIRS = /^(Media|AutoSaves|loops|worked|projects_rpp|backup|backups|exports?)$/i;

function prettify(value) {
  const text = String(value)
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function trackTitle(fileName) {
  let name = fileName.replace(/\.[^.]+$/, "");
  name = name.replace(/^\d+[_-]zqwy[_-]/i, "");
  name = name.replace(/^zqwy[_-]/i, "");
  return prettify(name) || fileName;
}

function trackOrder(fileName) {
  const match = fileName.match(/^(\d+)[_-]/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

function albumTitle(albumId) {
  if (albumId === "!not_sorted") return "Not sorted";
  return prettify(albumId.replace(/^!/, ""));
}

let ffprobeAvailable = false;

// ffprobe understands every supported format, but the archive is Ogg/Opus, and
// its duration can be read directly. Keeping ffprobe optional means a clean
// container (node:24-bookworm-slim has no ffmpeg) still writes real durations
// instead of null, so the player does not have to discover them on playback.
async function ensureFfprobe() {
  try {
    await execFileAsync("ffprobe", ["-version"], {
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    return true;
  } catch {
    return false;
  }
}

// Ogg Opus stores the end position in the granule of its last page. The
// OpusHead packet carries a pre-skip, so duration is
// (lastGranule - preSkip) / 48000. Page payloads are skipped via the segment
// table, so only Ogg headers are inspected.
function readOggOpusDuration(absolutePath) {
  let fd;
  try {
    fd = fs.openSync(absolutePath, "r");
    const size = fs.fstatSync(fd).size;
    const chunkSize = 1024 * 1024;
    let offset = 0;
    let carry = Buffer.alloc(0);
    let preSkip = null;
    let lastGranule = null;

    while (offset < size) {
      const length = Math.min(chunkSize, size - offset);
      const chunk = Buffer.allocUnsafe(length);
      fs.readSync(fd, chunk, 0, length, offset);
      offset += length;

      const data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      let position = 0;

      while (position + 27 <= data.length) {
        if (data[position] !== 0x4f || data[position + 1] !== 0x67
          || data[position + 2] !== 0x67 || data[position + 3] !== 0x53) {
          break;
        }

        const segments = data[position + 26];
        const tableEnd = position + 27 + segments;
        if (tableEnd > data.length) break;

        let payloadLength = 0;
        for (let i = 0; i < segments; i += 1) {
          payloadLength += data[position + 27 + i];
        }
        const pageEnd = tableEnd + payloadLength;
        if (pageEnd > data.length) break;

        const granule = data.readBigInt64LE(position + 6);
        if (granule >= 0n && (lastGranule === null || granule > lastGranule)) {
          lastGranule = granule;
        }

        if (preSkip === null && payloadLength >= 19) {
          const packet = data.subarray(tableEnd, pageEnd);
          if (packet.subarray(0, 8).toString("ascii") === "OpusHead") {
            preSkip = packet.readUInt16LE(10);
          }
        }

        position = pageEnd;
      }

      carry = data.subarray(position);
    }

    if (preSkip === null || lastGranule === null) return null;
    const seconds = Number(lastGranule - BigInt(preSkip)) / 48000;
    return Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds * 1000) / 1000
      : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

// Read the duration once at generation time so the catalog can show it before
// the visitor presses play. Never fails the whole build if a single file is
// unreadable. The probe is async because ffprobe is an external process: many
// tracks can be probed at once (see the pool below) instead of waiting for one
// file at a time.
async function probeDuration(relativePath) {
  const absolutePath = path.join(PROJECT, relativePath);
  if (ffprobeAvailable) {
    try {
      const { stdout } = await execFileAsync("ffprobe", [
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        absolutePath,
      ], { encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024 });
      const seconds = Number.parseFloat(stdout);
      if (Number.isFinite(seconds) && seconds > 0) {
        return Math.round(seconds * 1000) / 1000;
      }
    } catch {
      // Fall through to the built-in Ogg/Opus reader.
    }
  }
  return readOggOpusDuration(absolutePath);
}

function findCover(albumId) {
  const dir = path.join(COVERS_DIR, albumId);
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const ext of COVER_EXT) {
    const file = entries.find((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(ext));
    if (file) {
      return `src/covers/${albumId}/${file.name}`;
    }
  }
  return null;
}

function walk(dir, isRoot = false) {
  const result = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!isRoot && SKIP_DIRS.test(entry.name)) continue;
      result.push(...walk(full, false));
      continue;
    }
    if (!entry.isFile()) continue;
    if (entry.name.startsWith(".")) continue;
    if (!AUDIO_EXT.has(path.extname(entry.name).toLowerCase())) continue;
    if (/^orig[_-]/i.test(entry.name)) continue;
    result.push(full);
  }
  return result;
}

if (!fs.existsSync(TRACKS_DIR)) {
  console.error(`Нет каталога с треками: ${TRACKS_DIR}`);
  process.exit(1);
}

const albums = [];
let totalTracks = 0;

for (const entry of fs.readdirSync(TRACKS_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  if (entry.name.startsWith(".")) continue;

  const albumId = entry.name;
  const root = path.join(TRACKS_DIR, albumId);
  // Служебные каталоги верхнего уровня (например, !not_sorted) — это релизы,
  // поэтому фильтр SKIP_DIRS применяется только ниже первого уровня.
  const files = walk(root, true).sort((a, b) => {
    const byNumber = trackOrder(path.basename(a)) - trackOrder(path.basename(b));
    return byNumber || path.basename(a).localeCompare(path.basename(b), "ru");
  });
  if (!files.length) continue;

  // Группируем файлы по названию без расширения: один трек может быть
  // доступен сразу в .opus/.mp3/.wav/.flac. В каталоге хранится карта
  // реально существующих файлов, а плеер выбирает из неё нужный формат.
  const groups = new Map();
  for (const file of files) {
    const ext = path.extname(file);
    const base = file.slice(0, -ext.length);
    const relative = path.relative(PROJECT, file).split(path.sep).join("/");
    let entry = groups.get(base);
    if (!entry) {
      entry = { base, formats: {} };
      groups.set(base, entry);
    }
    entry.formats[ext.slice(1).toLowerCase()] = relative;
  }

  const tracks = [...groups.values()].map((entry) => {
    const preferred = FORMAT_PRIORITY
      .map((ext) => entry.formats[ext.slice(1)])
      .find(Boolean) || Object.values(entry.formats)[0];
    let size = 0;
    try { size = fs.statSync(path.join(PROJECT, preferred)).size; } catch {}
    return {
      title: trackTitle(path.basename(entry.base)),
      path: preferred,
      size,
      duration: null,
      formats: entry.formats,
    };
  });

  totalTracks += tracks.length;
  albums.push({
    id: albumId,
    title: albumTitle(albumId),
    cover: findCover(albumId),
    tracks,
  });
}

// ffprobe is a separate process per track. Running all tracks sequentially used
// exactly one core for ~300 files; a bounded pool spreads them over the machine
// while keeping the output order (and therefore the JSON) deterministic.
const jobs = resolveJobs();
if (totalTracks) {
  ffprobeAvailable = await ensureFfprobe();
  if (ffprobeAvailable) {
    console.log(`Длительности: ${totalTracks} треков, параллельных ffprobe: ${jobs}...`);
  } else {
    console.log(`Длительности: ${totalTracks} треков, встроенный Ogg/Opus-парсер (ffprobe не найден): ${jobs}...`);
  }
}
await mapLimit(albums.flatMap((album) => album.tracks), jobs, async (track) => {
  track.duration = await probeDuration(track.path);
});

const missingDurations = albums
  .flatMap((album) => album.tracks)
  .filter((track) => track.duration === null)
  .map((track) => track.path);
if (missingDurations.length) {
  console.warn(`Предупреждение: не удалось прочитать длительность ${missingDurations.length} треков:`);
  for (const file of missingDurations.slice(0, 10)) console.warn(`  ${file}`);
  if (missingDurations.length > 10) console.warn(`  … и ещё ${missingDurations.length - 10}`);
  if (!ffprobeAvailable) {
    console.warn("Для форматов кроме Ogg/Opus установите ffprobe (пакет ffmpeg).");
  }
}

albums.sort((a, b) => a.title.localeCompare(b.title, "ru"));

const payload = {
  generatedAt: new Date().toISOString(),
  trackCount: totalTracks,
  albumCount: albums.length,
  albums,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
writeFileSafe(OUT_FILE, `${JSON.stringify(payload)}\n`);

const sizeKb = Math.round(fs.statSync(OUT_FILE).size / 1024);
console.log(`Каталог музыки: ${albums.length} релизов, ${totalTracks} треков`);
console.log(`Записано: ${path.relative(PROJECT, OUT_FILE)} (${sizeKb} КБ)`);
