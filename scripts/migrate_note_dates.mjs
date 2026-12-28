#!/usr/bin/env node
/*
 * One-off / maintenance migration: pin each canonical RU note's creation date
 * (`created: YYYY-MM-DD`) and last modification date (`modified: YYYY-MM-DD`) in
 * YAML front matter so edits and rebuilds never lose or replace them.
 *
 * Best available creation date wins:
 *   1. explicit `date:` / `created:` in the note itself (front matter or
 *      imported TiddlyWiki field block),
 *   2. `created:` / `date:` of a matching .tid / .meta source,
 *   3. earliest git commit that touched the note (or its .txt predecessor),
 *   4. file birthtime / mtime.
 *
 * Modification date uses `modified:` in the note or its .tid / .meta sidecar,
 * then the latest git commit that touched it, then file mtime (never earlier
 * than the creation date).
 *
 * Usage: node scripts/migrate_note_dates.mjs [--dry-run] [--verbose]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { writeFileSafe } from "./lib/write-file-safe.mjs";
import { syncNoteDates } from "./lib/note-date-watcher.mjs";
import {
  NOTES_DIR,
  NOTES_RU_DIR,
  frontmatterDate,
  frontmatterModified,
  isoDate,
  normalizeNoteDate,
  parseFrontmatter,
  walkNotes,
  withNoteDates,
} from "./lib/notes-source.mjs";

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DRY_RUN = process.argv.includes("--dry-run");
const VERBOSE = process.argv.includes("--verbose");

function fieldsFromRaw(raw, key) {
  const { fields } = parseFrontmatter(raw);
  if (key === "date") return frontmatterDate(fields);
  if (key === "modified") return frontmatterModified(fields);
  return "";
}

/** Find a date field outside front matter (e.g. TiddlyWiki field block). */
function dateFromTiddler(raw, key = "date") {
  const pattern = new RegExp(`^\\s*(?:${key === "date" ? "date|created" : "modified"})\\s*:\\s*(\\d{4}-\\d{2}-\\d{2}|\\d{8}\\d*)\\s*$`, "m");
  return normalizeNoteDate(pattern.exec(String(raw || ""))?.[1]);
}

function noteField(raw, key) {
  return fieldsFromRaw(raw, key) || dateFromTiddler(raw, key);
}

/** Earliest and latest commit dates per path touched inside src/notes/ru. */
function gitDates() {
  const out = execFileSync("git", [
    "log", "--format=%ad%x00", "--date=short", "--name-only", "-z", "--", "src/notes/ru",
  ], { cwd: PROJECT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const first = new Map();
  const last = new Map();
  let current = "";
  for (const chunk of out.split("\0")) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(chunk)) { current = chunk; continue; }
    if (!chunk || !current) continue;
    const prev = first.get(chunk);
    if (!prev || current < prev) first.set(chunk, current);
    if (!last.has(chunk)) last.set(chunk, current); // log is newest-first
  }
  return { first, last };
}

/** Dates keyed by tiddler title / base file name for sidecar .tid/.meta notes. */
function tiddlerDates() {
  const byName = { date: new Map(), modified: new Map() };
  const byTitle = { date: new Map(), modified: new Map() };
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!/\.(tid|meta)$/i.test(entry.name)) continue;
      const raw = fs.readFileSync(full, "utf8");
      const base = entry.name.replace(/(\.md)?\.(meta|tid)$/i, "").toLowerCase();
      const title = /^title:\s*(.+)$/m.exec(raw)?.[1]?.trim().toLowerCase();
      for (const key of ["date", "modified"]) {
        const value = dateFromTiddler(raw, key);
        if (!value) continue;
        if (!byName[key].has(base)) byName[key].set(base, value);
        if (title && !byTitle[key].has(title)) byTitle[key].set(title, value);
      }
    }
  };
  walk(NOTES_RU_DIR);
  return { byName, byTitle };
}

function candidatePaths(relative) {
  const base = relative.replace(/\.md$/i, "");
  const out = new Set([
    relative,
    `${base}.txt`,
    base,
    `${base}.md.meta`,
    `${base}.meta`,
    `${base}.tid`,
  ]);
  if (base.startsWith("it/")) {
    const legacy = base.slice("it/".length);
    out.add(`${legacy}.txt`);
    out.add(`${legacy}.md.meta`);
    out.add(`${legacy}.meta`);
    out.add(`${legacy}.tid`);
  }
  return [...out].map((p) => `src/notes/ru/${p}`);
}

function resolveDates(file, git, tiddlers) {
  const raw = fs.readFileSync(file, "utf8");
  const relative = path.relative(NOTES_RU_DIR, file).replace(/\\/g, "/");
  const base = path.basename(file, ".md");
  const candidates = candidatePaths(relative);
  const title = /^#\s+(.+)$/m.exec(raw)?.[1]?.trim().toLowerCase();

  let date = noteField(raw, "date");
  let dateSource = date ? "note" : "";
  let modified = noteField(raw, "modified");
  let modifiedSource = modified ? "note" : "";

  for (const candidate of candidates) {
    if (!/\.(tid|meta)$/i.test(candidate)) continue;
    const full = path.join(PROJECT, candidate);
    if (!fs.existsSync(full)) continue;
    const sidecar = fs.readFileSync(full, "utf8");
    if (!date) {
      date = dateFromTiddler(sidecar, "date");
      if (date) dateSource = "tiddler";
    }
    if (!modified) {
      modified = dateFromTiddler(sidecar, "modified");
      if (modified) modifiedSource = "tiddler";
    }
  }

  for (const key of ["date", "modified"]) {
    if ((key === "date" && date) || (key === "modified" && modified)) continue;
    const byName = tiddlers.byName[key].get(base.toLowerCase());
    const byTitle = title ? tiddlers.byTitle[key].get(title) : "";
    if (byName || byTitle) {
      if (key === "date") { date = byName || byTitle; dateSource = "tiddler"; }
      else { modified = byName || byTitle; modifiedSource = "tiddler"; }
    }
  }

  const gitFound = (map) => candidates.map((candidate) => map.get(candidate)).filter(Boolean).sort();
  if (!date) {
    const dates = gitFound(git.first);
    if (dates.length) { date = dates[0]; dateSource = "git"; }
  }
  if (!modified) {
    const dates = gitFound(git.last);
    if (dates.length) { modified = dates[dates.length - 1]; modifiedSource = "git"; }
  }

  const stat = fs.statSync(file);
  const mtime = isoDate(stat.mtimeMs) || "";
  if (!date) { date = isoDate(stat.birthtimeMs) || mtime || new Date().toISOString().slice(0, 10); dateSource = "mtime"; }
  if (!modified) { modified = mtime || date; modifiedSource = "mtime"; }
  if (modified < date) modified = date;

  return { date, dateSource, modified, modifiedSource };
}

const git = gitDates();
const tiddlers = tiddlerDates();
const files = walkNotes(NOTES_RU_DIR);
const counts = { note: 0, tiddler: 0, git: 0, mtime: 0 };
let updated = 0;

for (const file of files) {
  const { date, dateSource, modified, modifiedSource } = resolveDates(file, git, tiddlers);
  const raw = fs.readFileSync(file, "utf8");
  const next = withNoteDates(raw, { created: date, modified });
  counts[dateSource] += 1;
  if (VERBOSE) console.log(`${dateSource.padEnd(7)} ${date}  modified: ${modified} (${modifiedSource})  ${path.relative(PROJECT, file)}`);
  if (next !== raw) {
    updated += 1;
    if (!DRY_RUN) writeFileSafe(file, next);
  }
}

// Translations inherit both dates from their canonical RU note.
const translationHeals = syncNoteDates({ notesDir: NOTES_DIR, write: !DRY_RUN });
if (DRY_RUN) console.log(`Переводы к выравниванию по RU: ${translationHeals.length}`);

const label = DRY_RUN ? "сухой прогон" : "обновлено";
console.log(`Заметки: ${files.length}, ${label}: ${updated}`);
console.log(`Источники дат создания: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(", ")}`);
