#!/usr/bin/env node
/*
 * Последовательная и восстанавливаемая пересборка заметок.
 *
 * Генераторы (build_wiki_notes.mjs → страницы + граф + словарь,
 * build_search_index.mjs → поисковый индекс) пишут не в dev/, а в отдельный
 * staging-каталог. Пока все они не завершились успешно, опубликованный dev/
 * остаётся прежним. Публикация — это серия атомарных rename с backup и
 * журналом, поэтому прерванную публикацию можно откатить при следующем старте.
 *
 * Очередь сериализует запросы. Перед публикацией менеджер повторно считает
 * версию исходников: если во время генерации кто-то сохранил заметку, staging
 * выбрасывается и сборка повторяется уже для новой версии.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { NOTES_DIR, PRIVATE_NOTE_DIR } from "./notes-source.mjs";
import { writeFileSafe } from "./write-file-smb-safe.mjs";

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PROJECT_ROOT = path.resolve(HERE, "../..");
export const DEFAULT_STAGING_ROOT = path.join(DEFAULT_PROJECT_ROOT, ".cache", "note-rebuild");
export const PUBLISH_JOURNAL = "publish-journal.json";
export const REBUILD_STAGE_ENV = "ZQWY_REBUILD_STAGE";

// Всё, что пересборка заметок публикует в dev/. Пути относительны dev/.
export const NOTE_REBUILD_TARGETS = Object.freeze({
  dirs: ["modules/wiki/zqwy"],
  files: [
    "data/wiki-notes.json",
    "data/note-graph.json",
    "data/wiki-dictionary.json",
    "data/search-index.json",
  ],
});

const SOURCE_EXTENSIONS = new Set([".md", ".txt"]);
const JSON_TARGETS = new Set(NOTE_REBUILD_TARGETS.files.filter((file) => file.endsWith(".json")));

function isPrivateSource(file, notesDir) {
  const relative = path.relative(notesDir, file)
    .replace(/\\/g, "/")
    .replace(/^(en|et|de|myv|ru)\//, "");
  return relative === PRIVATE_NOTE_DIR || relative.startsWith(`${PRIVATE_NOTE_DIR}/`);
}

function walkSourceFiles(dir, out, notesDir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (isPrivateSource(full, notesDir)) continue;
    if (entry.isDirectory()) {
      walkSourceFiles(full, out, notesDir);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    // Генератор читает .md, а .txt и файлы без расширения сначала
    // нормализует в .md. Картинки/PDF в версию исходников не входят.
    if (ext && !SOURCE_EXTENSIONS.has(ext)) continue;
    out.push(full);
  }
}

function sourceFiles(notesDir) {
  const files = [];
  walkSourceFiles(notesDir, files, notesDir);
  for (const extra of [
    path.join(notesDir, "i18n.json"),
    path.join(notesDir, "..", "notes-i18n", "index.json"),
  ]) {
    if (fs.existsSync(extra)) files.push(extra);
  }
  return files.sort();
}

/**
 * Версия исходных данных: путь + размер + mtime + содержимое каждого файла,
 * который читает генератор заметок. Намеренно не зависит от dev/.
 */
export function computeNotesSourceVersion(notesDir = NOTES_DIR) {
  const hash = crypto.createHash("sha256");
  hash.update("zqwy-note-source-v1\n");
  for (const file of sourceFiles(notesDir)) {
    const relative = path.relative(notesDir, file).replace(/\\/g, "/");
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      continue;
    }
    hash.update(relative);
    hash.update("\0");
    hash.update(`${stat.size}\0${Math.trunc(stat.mtimeMs)}\0`);
    try {
      hash.update(fs.readFileSync(file));
    } catch {
      hash.update("<unreadable>");
    }
    hash.update("\0");
  }
  return hash.digest("hex");
}

function ensureParent(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function validateJsonTarget(relative, value, problems) {
  if (relative === "data/wiki-notes.json") {
    if (!value || !Array.isArray(value.notes)) problems.push(`${relative}: нет массива notes`);
    return;
  }
  if (relative === "data/note-graph.json") {
    if (!value || !Array.isArray(value.nodes) || !Array.isArray(value.links)) {
      problems.push(`${relative}: нет nodes/links`);
    }
    return;
  }
  if (relative === "data/wiki-dictionary.json") {
    if (!value || !Array.isArray(value.words)) problems.push(`${relative}: нет массива words`);
    return;
  }
  if (relative === "data/search-index.json") {
    if (!value || !Array.isArray(value.items)) problems.push(`${relative}: нет массива items`);
  }
}

/** Проверяем staging до публикации: файлы существуют, JSON читается. */
export function validateStagedOutputs({
  stagingDir,
  target = "dev",
  targets = NOTE_REBUILD_TARGETS,
} = {}) {
  const stageRoot = path.join(stagingDir, target);
  const problems = [];
  for (const relative of targets.dirs) {
    const dir = path.join(stageRoot, relative);
    let stat = null;
    try { stat = fs.statSync(dir); } catch {}
    if (!stat?.isDirectory()) problems.push(`${target}/${relative}: нет каталога`);
  }
  for (const relative of targets.files) {
    const file = path.join(stageRoot, relative);
    let stat = null;
    try { stat = fs.statSync(file); } catch {}
    if (!stat?.isFile()) {
      problems.push(`${target}/${relative}: нет файла`);
      continue;
    }
    if (!JSON_TARGETS.has(relative)) continue;
    try {
      validateJsonTarget(relative, readJsonFile(file), problems);
    } catch (error) {
      problems.push(`${target}/${relative}: битый JSON (${error.message})`);
    }
  }
  if (problems.length) {
    const error = new Error(`Staging пересборки неполный: ${problems.join("; ")}`);
    error.code = "REBUILD_STAGING_INVALID";
    error.problems = problems;
    throw error;
  }
}

function writePublishJournal(stagingDir, journal) {
  writeFileSafe(path.join(stagingDir, PUBLISH_JOURNAL), `${JSON.stringify(journal)}\n`);
}

function setJournalCommitted(stagingDir, journal) {
  writePublishJournal(stagingDir, { ...journal, committed: true, committedAt: new Date().toISOString() });
}

/**
 * Публикует staging поверх dev/ одной транзакцией.
 *
 * Сначала снимаем backup и пишем журнал, затем атомарно заменяем файлы и
 * каталог страниц. При любой ошибке все уже заменённые цели откатываются.
 * После успеха журнал помечается committed, backup и staging удаляются.
 */
export function publishStagedOutputs({
  stagingDir,
  projectRoot = DEFAULT_PROJECT_ROOT,
  target = "dev",
  targets = NOTE_REBUILD_TARGETS,
} = {}) {
  const stageRoot = path.join(stagingDir, target);
  const finalRoot = path.join(projectRoot, target);
  const backupRoot = path.join(stagingDir, "backup");
  const operations = [];
  const rollbackErrors = [];
  let journal = null;

  const rollback = () => {
    for (const operation of [...operations].reverse()) {
      try {
        if (operation.kind === "file") {
          if (!operation.installed) continue;
          if (operation.existed) fs.renameSync(operation.backup, operation.final);
          else fs.rmSync(operation.final, { force: true });
          continue;
        }
        if (operation.installed) {
          fs.rmSync(operation.final, { recursive: true, force: true });
          if (operation.existed) fs.renameSync(operation.backup, operation.final);
        } else if (operation.movedOld) {
          fs.renameSync(operation.backup, operation.final);
        }
      } catch (error) {
        // Откат best-effort: основную ошибку важнее сохранить, но если не
        // получилось вернуть старое состояние, staging и журнал нужны запуску.
        rollbackErrors.push(error);
      }
    }
  };

  try {
    journal = {
      version: "1",
      target,
      startedAt: new Date().toISOString(),
      committed: false,
      dirs: targets.dirs.map((relative) => ({
        relative,
        existed: fs.existsSync(path.join(finalRoot, relative)),
      })),
      files: targets.files.map((relative) => ({
        relative,
        existed: fs.existsSync(path.join(finalRoot, relative)),
      })),
    };
    writePublishJournal(stagingDir, journal);

    // Сначала backup всех файлов: копия позволяет откатиться даже после
    // атомарной замены. Каталоги дороже копировать, их переносим rename.
    for (const entry of journal.files) {
      const operation = {
        kind: "file",
        final: path.join(finalRoot, entry.relative),
        backup: path.join(backupRoot, entry.relative),
        existed: entry.existed,
        installed: false,
      };
      operations.push(operation);
      if (operation.existed) {
        ensureParent(operation.backup);
        writeFileSafe(operation.backup, fs.readFileSync(operation.final, "utf8"));
      }
    }

    for (const operation of operations) {
      const relative = path.relative(finalRoot, operation.final);
      const staged = path.join(stageRoot, relative);
      ensureParent(operation.final);
      fs.renameSync(staged, operation.final);
      operation.installed = true;
    }

    for (const entry of journal.dirs) {
      const operation = {
        kind: "dir",
        final: path.join(finalRoot, entry.relative),
        backup: path.join(backupRoot, entry.relative),
        existed: entry.existed,
        movedOld: false,
        installed: false,
      };
      operations.push(operation);
      if (operation.existed) {
        ensureParent(operation.backup);
        fs.renameSync(operation.final, operation.backup);
        operation.movedOld = true;
      }
      try {
        ensureParent(operation.final);
        fs.renameSync(path.join(stageRoot, entry.relative), operation.final);
        operation.installed = true;
      } catch (error) {
        if (operation.movedOld) {
          fs.renameSync(operation.backup, operation.final);
          operation.movedOld = false;
        }
        throw error;
      }
    }

    setJournalCommitted(stagingDir, journal);
    fs.rmSync(backupRoot, { recursive: true, force: true });
    fs.rmSync(stagingDir, { recursive: true, force: true });
    return { published: true, dirs: targets.dirs, files: targets.files };
  } catch (error) {
    rollback();
    if (rollbackErrors.length) {
      // Откат неполный: оставляем journal/backup, чтобы recoverStagingRoot
      // закончил откат при следующем старте.
      error.rollbackErrors = rollbackErrors;
      error.keepStaging = true;
      if (journal) {
        try {
          writePublishJournal(stagingDir, {
            ...journal,
            failedAt: new Date().toISOString(),
            rollbackFailed: true,
          });
        } catch {}
      }
      throw error;
    }
    // Откат удался: мусор в .cache не нужен, следующая сборка начнётся чистой.
    try { fs.rmSync(backupRoot, { recursive: true, force: true }); } catch {}
    try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch {}
    throw error;
  }
}

/**
 * Восстанавливает прерванную публикацию (например, после kill -9).
 * Незавершённый журнал откатывает цели к backup; committed просто убирает мусор.
 */
export function recoverInterruptedPublish({
  stagingDir,
  projectRoot = DEFAULT_PROJECT_ROOT,
} = {}) {
  const journalFile = path.join(stagingDir, PUBLISH_JOURNAL);
  let journal;
  try {
    journal = readJsonFile(journalFile);
  } catch {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    return { recovered: false, removed: true };
  }

  if (journal?.committed) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    return { recovered: false, removed: true };
  }

  const finalRoot = path.join(projectRoot, journal.target || "dev");
  const backupRoot = path.join(stagingDir, "backup");
  for (const entry of journal.dirs || []) {
    const final = path.join(finalRoot, entry.relative);
    const backup = path.join(backupRoot, entry.relative);
    if (fs.existsSync(backup)) {
      fs.rmSync(final, { recursive: true, force: true });
      ensureParent(final);
      fs.renameSync(backup, final);
    } else if (!entry.existed) {
      fs.rmSync(final, { recursive: true, force: true });
    }
  }
  for (const entry of journal.files || []) {
    const final = path.join(finalRoot, entry.relative);
    const backup = path.join(backupRoot, entry.relative);
    if (fs.existsSync(backup)) {
      ensureParent(final);
      writeFileSafe(final, fs.readFileSync(backup, "utf8"));
    } else if (!entry.existed) {
      fs.rmSync(final, { force: true });
    }
  }
  fs.rmSync(stagingDir, { recursive: true, force: true });
  return { recovered: true, removed: true, journal };
}

/** Убирает старые staging-каталоги и восстанавливает прерванные публикации. */
export function recoverStagingRoot({
  stagingRoot = DEFAULT_STAGING_ROOT,
  projectRoot = DEFAULT_PROJECT_ROOT,
} = {}) {
  let entries;
  try {
    entries = fs.readdirSync(stagingRoot, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return { recovered: 0, removed: 0 };
    throw error;
  }
  let recovered = 0;
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("stage-")) continue;
    const result = recoverInterruptedPublish({
      stagingDir: path.join(stagingRoot, entry.name),
      projectRoot,
    });
    if (result.recovered) recovered += 1;
    else removed += 1;
  }
  return { recovered, removed };
}

function stageDirectoryName() {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "");
  return `stage-${stamp}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
}

function stageErrorMessage(error) {
  const stderr = String(error?.stderr || "").trim();
  const stdout = String(error?.stdout || "").trim();
  return (stderr || stdout || error?.message || String(error)).slice(0, 4000);
}

function createScriptStage(name, script, projectRoot, scriptsDir) {
  return {
    name,
    async run({ stagingDir }) {
      const env = { ...process.env, [REBUILD_STAGE_ENV]: stagingDir };
      try {
        const result = await execFileAsync(process.execPath, [path.join(scriptsDir, script)], {
          cwd: projectRoot,
          env,
          maxBuffer: 16 * 1024 * 1024,
        });
        return { stdout: result.stdout, stderr: result.stderr };
      } catch (error) {
        const wrapped = new Error(`Генератор ${script} завершился с ошибкой: ${stageErrorMessage(error)}`);
        wrapped.code = "REBUILD_GENERATOR_FAILED";
        wrapped.generator = script;
        wrapped.exitCode = typeof error?.code === "number" ? error.code : null;
        wrapped.stdout = error?.stdout || "";
        wrapped.stderr = error?.stderr || "";
        throw wrapped;
      }
    },
  };
}

export function defaultRebuildStages({
  projectRoot = DEFAULT_PROJECT_ROOT,
  scriptsDir = path.join(projectRoot, "scripts"),
} = {}) {
  return [
    createScriptStage("notes+graph", "build_wiki_notes.mjs", projectRoot, scriptsDir),
    createScriptStage("search-index", "build_search_index.mjs", projectRoot, scriptsDir),
  ];
}

function asRebuildError(error, { stage, attempts, durationMs, version } = {}) {
  if (error?.rebuild) {
    if (error.keepStaging) error.rebuild.keepStaging = true;
    return error;
  }
  const detail = stageErrorMessage(error) || "неизвестная ошибка";
  const stageLabel = stage ? ` на этапе «${stage}»` : "";
  const wrapped = new Error(`Пересборка заметок не удалась${stageLabel}: ${detail}`);
  wrapped.code = "REBUILD_FAILED";
  wrapped.stage = stage || null;
  wrapped.cause = error;
  wrapped.rebuild = {
    ok: false,
    status: "failed",
    stage: stage || null,
    attempts: attempts || 0,
    durationMs: durationMs || 0,
    version: version || null,
    error: wrapped.message,
    keepStaging: Boolean(error?.keepStaging),
  };
  return wrapped;
}

/**
 * Менеджер очереди пересборки.
 *
 * request() возвращает promise, который разрешается только после публикации
 * согласованного результата. Если исходники изменились во время генерации,
 * staging выбрасывается и генерация повторяется. Запросы, пришедшие во время
 * сборки, ждут следующего стабильного результата (или коалесцируются, если
 * версия исходников не изменилась).
 */
export function createNoteRebuildManager(options = {}) {
  const projectRoot = options.projectRoot || DEFAULT_PROJECT_ROOT;
  const stagingRoot = options.stagingRoot || (projectRoot === DEFAULT_PROJECT_ROOT
    ? DEFAULT_STAGING_ROOT
    : path.join(projectRoot, ".cache", "note-rebuild"));
  const notesDir = options.notesDir || (projectRoot === DEFAULT_PROJECT_ROOT
    ? NOTES_DIR
    : path.join(projectRoot, "src", "notes"));
  const sourceVersion = options.sourceVersion || (() => computeNotesSourceVersion(notesDir));
  const stages = options.stages || defaultRebuildStages({
    projectRoot,
    scriptsDir: options.scriptsDir || path.join(projectRoot, "scripts"),
  });
  const publish = options.publish || (({ stagingDir }) => publishStagedOutputs({ stagingDir, projectRoot }));
  const validate = options.validate || (({ stagingDir }) => validateStagedOutputs({ stagingDir }));
  const logger = options.logger || console;
  const maxStableAttempts = Math.max(1, Number(options.maxStableAttempts) || 8);
  const keepFailedStaging = Boolean(options.keepFailedStaging);

  if (options.recover !== false) {
    try {
      const recovered = recoverStagingRoot({ stagingRoot, projectRoot });
      if (recovered.recovered) {
        logger.warn?.(`Пересборка заметок: восстановлено прерванных публикаций — ${recovered.recovered}`);
      }
    } catch (error) {
      logger.warn?.(`Пересборка заметок: не удалось проверить staging: ${error.message}`);
    }
  }
  try { fs.mkdirSync(stagingRoot, { recursive: true }); } catch {}

  let queue = [];
  let running = false;
  let nextSequence = 1;
  let revision = 0;
  let lastResult = null;
  let lastError = null;

  function request(reason = "write") {
    const entry = {
      sequence: nextSequence++,
      reason,
      requestedAt: new Date().toISOString(),
    };
    const promise = new Promise((resolve, reject) => {
      entry.resolve = resolve;
      entry.reject = reject;
    });
    queue.push(entry);
    void pump();
    return promise;
  }

  function getStatus() {
    return {
      running,
      queued: queue.length,
      revision,
      last: lastResult,
      lastError: lastError?.rebuild || null,
    };
  }

  async function pump() {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        const batch = queue.splice(0);
        const startedAt = Date.now();
        let stageDir = null;
        let currentStage = null;
        let result = null;
        let failure = null;
        let attempts = 0;

        try {
          for (attempts = 1; attempts <= maxStableAttempts; attempts += 1) {
            stageDir = path.join(stagingRoot, stageDirectoryName());
            fs.mkdirSync(stageDir, { recursive: true });
            const before = sourceVersion();

            const stageResults = [];
            try {
              for (const stage of stages) {
                currentStage = stage.name;
                const stageStarted = Date.now();
                await stage.run({
                  projectRoot,
                  stagingDir: stageDir,
                  env: { ...process.env, [REBUILD_STAGE_ENV]: stageDir },
                  sourceVersion: before,
                });
                stageResults.push({
                  name: stage.name,
                  durationMs: Date.now() - stageStarted,
                });
              }

              currentStage = "source-version";
              const after = sourceVersion();
              if (after !== before) {
                // Пока шла генерация, исходники изменились: этот staging уже
                // устарел и не должен попасть в dev/.
                try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
                stageDir = null;
                continue;
              }

              currentStage = "validate";
              await validate({ stagingDir: stageDir, projectRoot });
              currentStage = "publish";
              await publish({ stagingDir: stageDir, projectRoot });
              stageDir = null;

              revision += 1;
              result = {
                ok: true,
                status: "published",
                version: after,
                versionShort: after.slice(0, 12),
                revision,
                attempts,
                generatedAt: new Date().toISOString(),
                durationMs: Date.now() - startedAt,
                stages: stageResults,
              };
              break;
            } catch (error) {
              throw asRebuildError(error, {
                stage: currentStage,
                attempts,
                durationMs: Date.now() - startedAt,
                version: before,
              });
            }
          }
          if (!result) {
            throw asRebuildError(
              new Error(`исходные данные менялись ${maxStableAttempts} раз подряд; попробуйте сохранить ещё раз`),
              { stage: "source-version", attempts, durationMs: Date.now() - startedAt },
            );
          }
        } catch (error) {
          failure = asRebuildError(error, {
            stage: currentStage,
            attempts,
            durationMs: Date.now() - startedAt,
          });
        } finally {
          if (stageDir) {
            if (keepFailedStaging || failure?.keepStaging) {
              logger.warn?.(`Пересборка заметок: staging сохранён для восстановления: ${stageDir}`);
            } else {
              try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
            }
          }
        }

        if (result) {
          lastResult = result;
          lastError = null;
          for (const entry of batch) entry.resolve({ ...result });

          // Если за время сборки пришли запросы, но версия исходников уже
          // совпадает с опубликованной, повторная генерация не нужна.
          let currentVersion = null;
          try { currentVersion = sourceVersion(); } catch {}
          if (currentVersion === result.version && queue.length) {
            const coalesced = queue.splice(0);
            for (const entry of coalesced) entry.resolve({ ...result });
          }
        } else {
          lastError = failure;
          for (const entry of batch) entry.reject(failure);
          const pending = queue.splice(0);
          for (const entry of pending) entry.reject(failure);
        }
      }
    } finally {
      running = false;
    }
  }

  return { request, getStatus };
}
