#!/usr/bin/env node
/*
 * Keeps `created` (creation) and `modified` (last edit) pinned in note front matter.
 *
 * The dev server writes both fields through its API, and this watcher covers
 * notes created or edited directly on disk (copying a file into src/notes/,
 * saving from an external editor, etc.). Plain-text `.txt` notes dropped into
 * src/notes/ are first converted to `.md` (without overwriting an existing
 * `.md`), then their front matter is healed like any other note. A debounced
 * check only rewrites a file when its front matter actually needs healing, so
 * watching never loops.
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

const NOTE_TEXT_EXT = ".txt";

function isMarkdownNoteFile(file) {
  return path.extname(String(file || "")).toLowerCase() === ".md";
}

function isTextNoteFile(file) {
  return path.extname(String(file || "")).toLowerCase() === NOTE_TEXT_EXT;
}

function isWatchableNoteFile(file) {
  return isMarkdownNoteFile(file) || isTextNoteFile(file);
}

function walkTextNotes(dir = NOTES_DIR) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (isPrivateNote(full)) continue;
    if (entry.isDirectory()) files.push(...walkTextNotes(full));
    else if (entry.isFile() && isTextNoteFile(entry.name)) files.push(full);
  }
  return files.sort();
}

/**
 * Convert a dropped .txt note to .md in place (same rules as normalizeNotes).
 * Returns the target .md path when a conversion happened, otherwise null.
 */
export function normalizeTxtNoteFile(file) {
  const full = path.resolve(String(file || ""));
  if (!isTextNoteFile(full) || isPrivateNote(full)) return null;
  let stat;
  try {
    stat = fs.statSync(full);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  if (!stat.isFile()) return null;
  const target = `${full.slice(0, -NOTE_TEXT_EXT.length)}.md`;
  if (fs.existsSync(target)) return null;
  let content;
  try {
    content = fs.readFileSync(full, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  if (content.includes("\0")) return null;
  writeFileSafe(target, content);
  try {
    fs.rmSync(full, { force: true });
  } catch (error) {
    // If the source disappeared after conversion, the .md is already in place.
    if (error?.code !== "ENOENT") throw error;
  }
  return target;
}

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

/**
 * Watch note files (.md and dropped .txt, which is converted to .md) and heal
 * front matter when one appears or changes.
 */
export function watchNoteDates({
  notesDir = NOTES_DIR,
  debounceMs = 250,
  pollMs = 2000,
  polling = false,
  onHealed = () => {},
  onError = (error) => console.error("zqwy: error watching note dates:", error),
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
    const toCheck = [];
    const convertedTxt = new Set();
    const addCheck = (file, refreshModified) => {
      const resolved = path.resolve(String(file));
      if (!toCheck.some((item) => item.file === resolved && item.refreshModified === refreshModified)) {
        toCheck.push({ file: resolved, refreshModified });
      }
    };

    for (const file of direct) {
      let target = file;
      try {
        if (isTextNoteFile(file)) {
          const converted = normalizeTxtNoteFile(file);
          if (!converted) continue;
          target = converted;
          convertedTxt.add(target);
          ownWrites.set(target, fs.readFileSync(target, "utf8"));
        }
      } catch (error) {
        onError(error);
        continue;
      }

      if (!isMarkdownNoteFile(target) || isPrivateNote(target)) continue;
      addCheck(target, true);
      // A canonical RU edit also refreshes dates in its translation counterparts.
      for (const translation of translationFilesFor(target, root)) {
        addCheck(translation, false);
      }
    }

    const healed = [];
    for (const { file, refreshModified } of toCheck) {
      try {
        if (isPrivateNote(file) || !isMarkdownNoteFile(file)) continue;
        const result = syncNoteFileDates(file, { notesDir: root, refreshModified });
        if (result?.changed) {
          writeFileSafe(file, result.content);
          ownWrites.set(file, result.content);
          healed.push(result);
        } else if (convertedTxt.has(file)) {
          // The .txt -> .md rename is itself a source change; rebuild even when
          // the converted markdown already had valid front matter dates.
          healed.push({ file, content: null, changed: true, convertedFromTxt: true });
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
    if (!isWatchableNoteFile(full)) return;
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
  const remember = (file) => {
    try { seen.set(file, Math.trunc(fs.statSync(file).mtimeMs)); } catch { /* gone */ }
  };

  // Convert any .txt notes that already exist before watching starts, so a file
  // dropped while the watcher was not running is also normalized. Queuing the
  // resulting .md lets the normal heal + rebuild path handle front matter.
  for (const file of walkTextNotes(root)) {
    try {
      const converted = normalizeTxtNoteFile(file);
      if (converted) {
        remember(converted);
        queue(converted);
        continue;
      }
    } catch (error) {
      onError(error);
    }
    remember(file);
  }
  for (const file of walkNotes(root)) remember(file);
  const poll = setInterval(() => {
    for (const file of [...walkNotes(root), ...walkTextNotes(root)]) {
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
    /** Tell the watcher about a write whose dates were already set by the editor. */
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
