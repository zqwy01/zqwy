#!/usr/bin/env node
/*
 * Keeps `created` (creation) and `modified` (last edit) pinned in note front matter.
 *
 * The dev server writes both fields through its API, and this watcher covers
 * notes created or edited directly on disk (copying a file into src/notes/,
 * saving from an external editor, etc.). A debounced check only rewrites a file
 * when its front matter actually needs healing, so watching never loops.
 */
import fs from "node:fs";
import path from "node:path";
import {
  NOTE_LANG_DIRS,
  NOTES_DIR,
  frontmatterDate,
  normalizeNoteDate,
  frontmatterModified,
  isoDate,
  isPrivateNote,
  noteRelative,
  parseFrontmatter,
  walkNotes,
  withNoteDates,
} from "./notes-source.mjs";
import { writeFileSafe } from "./write-file-safe.mjs";

/** Existing translation counterparts of a canonical RU note file. */
export function translationFilesFor(file, notesDir = NOTES_DIR) {
  const relative = noteRelative(file, notesDir);
  if (relative.startsWith("..") || relative.startsWith("bio/job/")) return [];
  const out = [];
  for (const lang of NOTE_LANG_DIRS) {
    if (lang === "ru") continue;
    const candidate = path.join(notesDir, lang, relative);
    if (path.resolve(candidate) !== path.resolve(file) && fs.existsSync(candidate)) out.push(candidate);
  }
  return out;
}

function canonicalDatesFor(file, notesDir = NOTES_DIR) {
  const relative = noteRelative(file, notesDir);
  if (relative.startsWith("..")) return null;
  const ruFile = path.join(notesDir, "ru", relative);
  if (path.resolve(ruFile) === path.resolve(file) || !fs.existsSync(ruFile)) return null;
  try {
    const { fields } = parseFrontmatter(fs.readFileSync(ruFile, "utf8"));
    const date = frontmatterDate(fields);
    const modified = frontmatterModified(fields);
    return date || modified ? { date, modified } : null;
  } catch {
    return null;
  }
}

/**
 * Compute the desired front matter for one note file without touching disk.
 * Translations inherit dates from the canonical RU note. `refreshModified` is
 * used for real file changes: the file's mtime becomes the new `modified` date.
 * Startup scans keep an existing `modified` date intact so historical dates are
 * not replaced by checkout times.
 */
export function syncNoteFileDates(file, {
  notesDir = NOTES_DIR,
  now,
  refreshModified = false,
} = {}) {
  let stat;
  let raw;
  try {
    stat = fs.statSync(file);
    if (!stat.isFile()) return null;
    raw = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  const today = isoDate(Date.now()) || "1970-01-01";
  // An explicitly supplied `now` overrides filesystem timestamps (e.g. in
  // tests or deterministic rebuilds); otherwise real birthtime/mtime wins so
  // legacy notes keep their original creation date.
  const fixedNow = now ? normalizeNoteDate(now) : "";
  const { fields } = parseFrontmatter(raw);
  const canonical = canonicalDatesFor(file, notesDir);
  const created = canonical?.date || fixedNow || isoDate(stat.birthtimeMs) || isoDate(stat.mtimeMs) || today;
  const date = canonical?.date || frontmatterDate(fields) || created;
  const mtimeDate = fixedNow || isoDate(stat.mtimeMs) || today;
  const proposedModified = refreshModified
    ? mtimeDate
    : (canonical?.modified || frontmatterModified(fields) || date);
  const modified = proposedModified < date ? date : proposedModified;
  const content = withNoteDates(raw, {
    created,
    modified,
    preferCreated: Boolean(canonical?.date),
  });
  return { file, content, changed: content !== raw, date, modified };
}

/** One-time scan: fills in missing dates without rewriting existing `modified`. */
export function syncNoteDates({ notesDir = NOTES_DIR, write = true } = {}) {
  const healed = [];
  for (const file of walkNotes(notesDir)) {
    const result = syncNoteFileDates(file, { notesDir });
    if (result?.changed) {
      if (write) writeFileSafe(file, result.content);
      healed.push(result);
    }
  }
  return healed;
}

/** Watch note markdown files and heal front matter when one appears or changes. */
export function watchNoteDates({
  notesDir = NOTES_DIR,
  debounceMs = 250,
  pollMs = 2000,
  polling = false,
  onHealed = () => {},
  onError = (error) => console.error("zqwy: ошибка наблюдения за датами заметок:", error),
} = {}) {
  const root = path.resolve(notesDir);
  const ownWrites = new Map();
  let pending = new Set();
  let timer = null;
  let closed = false;

  const flush = () => {
    timer = null;
    const direct = [...pending];
    pending = new Set();
    const toCheck = direct.map((file) => ({ file, refreshModified: true }));
    // A canonical RU edit also refreshes dates in its translation counterparts.
    for (const file of direct) {
      for (const translation of translationFilesFor(file, root)) {
        toCheck.push({ file: translation, refreshModified: false });
      }
    }
    const healed = [];
    for (const { file, refreshModified } of toCheck) {
      try {
        if (isPrivateNote(file) || path.extname(file).toLowerCase() !== ".md") continue;
        const result = syncNoteFileDates(file, { notesDir: root, refreshModified });
        if (result?.changed) {
          writeFileSafe(file, result.content);
          ownWrites.set(file, result.content);
          healed.push(result);
        }
      } catch (error) {
        onError(error);
      }
    }
    if (healed.length) {
      try { onHealed(healed); } catch (error) { onError(error); }
    }
  };

  const queue = (filename) => {
    if (!filename || closed) return;
    const full = path.resolve(root, String(filename));
    if (!full.startsWith(`${root}${path.sep}`) || isPrivateNote(full)) return;
    if (path.extname(full).toLowerCase() !== ".md") return;
    if (ownWrites.has(full)) {
      let current = null;
      try { current = fs.readFileSync(full, "utf8"); } catch { /* gone */ }
      if (current === ownWrites.get(full)) return; // echo of our own write
      ownWrites.delete(full);
    }
    pending.add(full);
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, debounceMs);
    timer.unref?.();
  };

  // inotify can miss a truncating write on overlayfs, so an mtime poll acts as
  // a safety net (and as the primary mode when `polling` is requested).
  const seen = new Map();
  for (const file of walkNotes(root)) {
    try { seen.set(file, Math.trunc(fs.statSync(file).mtimeMs)); } catch { /* gone */ }
  }
  const poll = setInterval(() => {
    for (const file of walkNotes(root)) {
      try {
        const mtime = Math.trunc(fs.statSync(file).mtimeMs);
        if (seen.get(file) !== mtime) {
          seen.set(file, mtime);
          queue(file);
        }
      } catch { seen.delete(file); }
    }
  }, polling ? pollMs : Math.max(pollMs, 5000));
  poll.unref?.();

  let watcher = null;
  if (!polling) {
    try {
      watcher = fs.watch(root, { recursive: true, persistent: false }, (_event, filename) => queue(filename));
    } catch {
      // Polling above already covers platforms without recursive fs.watch.
    }
  }

  return {
    /** Сообщить наблюдателю о записи, в которой даты уже проставлены редактором. */
    acknowledgeWrite(file, content) {
      ownWrites.set(path.resolve(String(file)), String(content));
    },
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      watcher?.close();
      if (poll) clearInterval(poll);
    },
  };
}
