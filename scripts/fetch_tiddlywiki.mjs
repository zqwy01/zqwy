#!/usr/bin/env node
/*
 * Download the current TiddlyWiki package into an ignored build cache.
 *
 * The engine is never committed: it lives in .cache/tiddlywiki/. With no
 * network, a previously downloaded version is reused (TIDDLYWIKI_OFFLINE=1
 * forces that behaviour). A specific release can be pinned with
 * TIDDLYWIKI_VERSION, e.g. `TIDDLYWIKI_VERSION=5.4.1 npm run wiki:tiddlywiki`.
 *
 * For TIDDLYWIKI_VERSION=latest the npm registry is checked at most once per
 * TIDDLYWIKI_CHECK_INTERVAL seconds (default 24h). So a new release is picked
 * up automatically on the next build after the interval, while repeated builds
 * do not pay for a network round-trip. TIDDLYWIKI_REFRESH=1 forces the check.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT = path.resolve(HERE, "..");
export const CACHE_DIR = path.join(PROJECT, ".cache", "tiddlywiki");
export const PACKAGE_DIR = path.join(CACHE_DIR, "node_modules", "tiddlywiki");
export const CLI_FILE = path.join(PACKAGE_DIR, "tiddlywiki.js");

const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const CHECK_FILE = path.join(CACHE_DIR, ".last-version-check");
const DEFAULT_CHECK_INTERVAL_SECONDS = 24 * 60 * 60;

function flag(name) {
  return ["1", "true", "yes", "on"].includes(String(process.env[name] || "").toLowerCase());
}

function checkIntervalSeconds() {
  const raw = Number(process.env.TIDDLYWIKI_CHECK_INTERVAL ?? DEFAULT_CHECK_INTERVAL_SECONDS);
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_CHECK_INTERVAL_SECONDS;
}

// Отметка живёт в .cache/tiddlywiki/, а в Docker этот каталог смонтирован как
// BuildKit cache mount. Поэтому интервал переживает пересборку слоя.
function versionCheckIsFresh() {
  const interval = checkIntervalSeconds();
  if (interval === 0) return false;
  try {
    return Date.now() - fs.statSync(CHECK_FILE).mtimeMs < interval * 1000;
  } catch {
    return false;
  }
}

function markVersionChecked() {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CHECK_FILE, `${new Date().toISOString()}\n`);
  } catch (error) {
    console.warn(`TiddlyWiki: не удалось сохранить отметку проверки версии: ${error.message}`);
  }
}

export function installedVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PACKAGE_DIR, "package.json"), "utf8")).version || null;
  } catch {
    return null;
  }
}

// На Windows запускается npm.cmd (пакетный файл): Node 22 запрещает
// execFileSync без shell: true и бросает EINVAL.
const EXEC_OPTIONS = process.platform === "win32" ? { shell: true } : {};

function latestVersion() {
  const raw = execFileSync(NPM, ["view", "tiddlywiki", "version", "--json"], {
    cwd: PROJECT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...EXEC_OPTIONS,
  });
  return JSON.parse(raw);
}

function install(version) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  console.log(`TiddlyWiki: загрузка ${version} в ${path.relative(PROJECT, CACHE_DIR)}/ ...`);
  const prefix = process.platform === "win32" ? `"${CACHE_DIR}"` : CACHE_DIR;
  execFileSync(NPM, [
    "install",
    "--prefix", prefix,
    "--no-save",
    "--no-audit",
    "--no-fund",
    "--loglevel=error",
    `tiddlywiki@${version}`,
  ], { cwd: PROJECT, stdio: "inherit", ...EXEC_OPTIONS });
}

export function ensureTiddlyWiki() {
  const requested = process.env.TIDDLYWIKI_VERSION || "latest";
  const offline = flag("TIDDLYWIKI_OFFLINE");
  const refresh = flag("TIDDLYWIKI_REFRESH");
  const current = installedVersion();

  let target = requested;
  let checkedLatest = false;

  if (offline && current) {
    target = current;
  } else if (requested === "latest" && !offline) {
    if (current && !refresh && versionCheckIsFresh()) {
      target = current;
      console.log(`TiddlyWiki: версия ${current} проверена недавно, сеть не нужна.`);
    } else {
      try {
        target = latestVersion();
        checkedLatest = true;
      } catch {
        if (!current) throw new Error("Не удалось узнать актуальную версию TiddlyWiki и в кэше её нет");
        console.warn("Не удалось проверить актуальную версию TiddlyWiki — используем кэш.");
        target = current;
      }
    }
  }

  if (!current || current !== target || refresh) {
    if (offline && !current) throw new Error("TiddlyWiki нет в кэше, а TIDDLYWIKI_OFFLINE=1 запрещает загрузку");
    install(target);
  } else {
    console.log(`TiddlyWiki: используем кэш ${current} (${path.relative(PROJECT, CACHE_DIR)}/)`);
  }

  // Отмечаем проверку только после успешной установки: если npm упал,
  // следующая сборка должна повторить попытку, а не ждать сутки.
  if (checkedLatest) markVersionChecked();

  if (!fs.existsSync(CLI_FILE)) {
    throw new Error(`TiddlyWiki загружен, но CLI не найден: ${CLI_FILE}`);
  }
  const version = installedVersion();
  console.log(`TiddlyWiki: готово, CLI ${version}`);
  return version;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    ensureTiddlyWiki();
  } catch (error) {
    console.error(`Ошибка загрузки TiddlyWiki: ${error.message}`);
    process.exitCode = 1;
  }
}
