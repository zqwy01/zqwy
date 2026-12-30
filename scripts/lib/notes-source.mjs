#!/usr/bin/env node
/*
 * Shared source layer for the note generators.
 *
 * Both scripts/build_wiki_notes.mjs (HTML pages for the zqwy notes mode) and
 * scripts/build_tiddlywiki.mjs (tiddlers for the TiddlyWiki build) must see
 * exactly the same set of notes. Keeping the reader/parser here avoids two
 * subtly different implementations drifting apart.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSafe } from "./write-file-safe.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const NOTES_DIR = path.resolve(HERE, "../..", "src", "notes");
export const NOTES_RU_DIR = path.join(NOTES_DIR, "ru");
export const NOTES_I18N_DIR = NOTES_DIR; // compatibility export

// Local bio/job notes are never published in any language. The filter lives
// here so every generator (wiki pages, graph, search, and TiddlyWiki) works
// with the same set of notes. Translations are picked up only for notes that
// pass this filter.
export const PRIVATE_NOTE_DIR = "bio/job";
export const NOTE_LANG_DIRS = new Set(["en", "et", "de", "myv", "ru"]);

function relativeFromNotes(file) {
  return path.relative(NOTES_DIR, file).replace(/\\/g, "/");
}

export function isPrivateNote(file) {
  const relative = relativeFromNotes(file).replace(/^(en|et|de|myv|ru)\//, "");
  return relative === PRIVATE_NOTE_DIR || relative.startsWith(`${PRIVATE_NOTE_DIR}/`);
}

export function noteRelative(file, root = NOTES_DIR) {
  const relative = path.relative(root, file).replace(/\\/g, "/");
  return relative.replace(/^(en|et|de|myv|ru)\//, "");
}

// Plain-text notes sometimes arrive as .txt or with no extension at all
// (e.g. "Панорамирование"). Convert them to .md in place so the walk below —
// and every subsequent build — sees them. Other formats (.tid, .meta, ...)
// are left untouched, and an existing .md note is never overwritten.
export function normalizeNotes(dir = NOTES_RU_DIR) {
  if (!fs.existsSync(dir)) return 0;
  let converted = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (isPrivateNote(full)) continue;
    if (entry.isDirectory()) {
      converted += normalizeNotes(full);
      continue;
    }
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (ext !== "" && ext !== ".txt") continue;
    const target = ext ? `${full.slice(0, -ext.length)}.md` : `${full}.md`;
    if (fs.existsSync(target)) continue;
    let content;
    try { content = fs.readFileSync(full, "utf8"); } catch { continue; }
    if (content.includes("\0")) continue;
    writeFileSafe(target, content);
    fs.rmSync(full, { force: true });
    converted += 1;
  }
  return converted;
}

export function walkNotes(dir = NOTES_RU_DIR) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (isPrivateNote(full)) continue;
    if (entry.isDirectory()) files.push(...walkNotes(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) files.push(full);
  }
  return files.sort();
}

export function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function safeUrl(value) {
  const url = String(value || "").trim();
  if (/^(https?:\/\/|mailto:|\/|\.{1,2}\/|#)/i.test(url)) return escapeHtml(url);
  return "#";
}

export function inlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g,
      (match, text, url) => `<a href="${safeUrl(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`);
}

function splitTableRow(line) {
  const trimmed = String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(String(line || ""));
}

function isTableRow(line) {
  const text = String(line || "").trim();
  return text.startsWith("|") && text.includes("|", 1);
}

export function markdownToHtml(value) {
  const lines = String(value || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let paragraph = [];
  let list = [];
  let code = [];
  let inCode = false;

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map(inlineMarkdown).join("<br>\n")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) out.push(`<ul>${list.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</ul>`);
    list = [];
  };
  const flushCode = () => {
    if (code.length) out.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
    code = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      if (inCode) { flushCode(); inCode = false; } else { flushParagraph(); flushList(); inCode = true; }
      continue;
    }
    if (inCode) { code.push(line); continue; }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(); flushList();
      const level = Math.min(heading[1].length + 1, 5); // h1 in markdown becomes page h2
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }

    // GFM-style pipe table: header row, separator row, then body rows.
    if (isTableRow(line) && isTableSeparator(lines[i + 1] || "")) {
      flushParagraph(); flushList();
      const headers = splitTableRow(line);
      const aligns = splitTableRow(lines[i + 1]).map((cell) => {
        const left = cell.startsWith(":");
        const right = cell.endsWith(":");
        if (left && right) return "center";
        if (right) return "right";
        if (left) return "left";
        return "";
      });
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      i -= 1;
      const th = headers.map((cell, idx) => {
        const align = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : "";
        return `<th${align}>${inlineMarkdown(cell)}</th>`;
      }).join("");
      const body = rows.map((row) => {
        const tds = headers.map((_, idx) => {
          const align = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : "";
          return `<td${align}>${inlineMarkdown(row[idx] || "")}</td>`;
        }).join("");
        return `<tr>${tds}</tr>`;
      }).join("");
      out.push(`<table class="md-table"><thead><tr>${th}</tr></thead>${body ? `<tbody>${body}</tbody>` : ""}</table>`);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      flushParagraph();
      list.push(line.replace(/^\s*[-*+]\s+/, ""));
      continue;
    }
    if (!line.trim()) {
      flushParagraph(); flushList();
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  flushParagraph(); flushList(); flushCode();
  return out.join("\n");
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "note";
}

const FRONTMATTER_RE = /^\uFEFF?\s*---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Accept `YYYY-MM-DD` and TiddlyWiki's `YYYYMMDDhhmmssnnn` dates. */
export function normalizeNoteDate(value) {
  const text = String(value || "").trim().replace(/^["']|["']$/g, "");
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const compact = iso ? null : /^(\d{4})(\d{2})(\d{2})\d*$/.exec(text);
  const candidate = iso ? iso[0] : compact ? `${compact[1]}-${compact[2]}-${compact[3]}` : "";
  if (!candidate) return "";
  const parsed = new Date(`${candidate}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === candidate ? candidate : "";
}

export function isoDate(ms) {
  const time = Number(ms);
  if (!Number.isFinite(time) || time <= 0) return "";
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function parseFrontmatter(raw) {
  const text = String(raw || "");
  const match = FRONTMATTER_RE.exec(text);
  if (!match) return { fields: {}, body: text, frontmatter: "" };
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
    if (!field) continue;
    fields[field[1].toLowerCase()] = field[2].trim().replace(/^["']|["']$/g, "");
  }
  return { fields, body: text.slice(match[0].length), frontmatter: match[0] };
}

export function frontmatterDate(fields) {
  return normalizeNoteDate(fields?.created || fields?.date || "");
}

export function frontmatterModified(fields) {
  return normalizeNoteDate(fields?.modified || fields?.updated || "");
}

export function frontmatterStatus(fields) {
  const value = String(fields?.status || "").trim().toLowerCase();
  return value || "";
}

/**
 * Pin creation (`created`) and last modification (`modified`) dates in YAML front
 * matter without changing the note body. An existing creation date always wins,
 * so edits and rebuilds never replace it with the modification time.
 */
export function withNoteDates(raw, { created = "", modified = "", preferCreated = false } = {}) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const today = isoDate(Date.now()) || "1970-01-01";
  const { fields, body, frontmatter } = parseFrontmatter(text);
  const proposedDate = normalizeNoteDate(created);
  const date = (preferCreated && proposedDate) || frontmatterDate(fields) || proposedDate || today;
  const proposedModified = normalizeNoteDate(modified) || frontmatterModified(fields) || normalizeNoteDate(created) || today;
  const updated = proposedModified < date ? date : proposedModified;
  const lines = frontmatter ? frontmatter.split(/\r?\n/) : ["---", "---", ""];
  const closeIndex = lines.findIndex((line, i) => i > 0 && /^---\s*$/.test(line));
  const end = closeIndex > 0 ? closeIndex : lines.length - 1;
  const head = lines.slice(1, end)
    .filter((line) => !/^\s*(date|created|modified|updated)\s*:/i.test(line));
  const out = ["---", `created: ${date}`, `modified: ${updated}`, ...head, "---", ""];
  return `${out.join("\n")}${frontmatter ? "" : "\n"}${body}`;
}

/** Insert or replace one front matter key (e.g. `section`) without touching the body. */
export function withFrontmatterField(raw, key, value) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const name = String(key || "").toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(name)) return text;
  const { frontmatter, body } = parseFrontmatter(text);
  if (!frontmatter) {
    return value ? `---\n${name}: ${String(value).trim()}\n---\n\n${text}` : text;
  }
  const lines = frontmatter.split(/\r?\n/);
  const closeIndex = lines.findIndex((line, i) => i > 0 && /^---\s*$/.test(line));
  const end = closeIndex > 0 ? closeIndex : lines.length - 1;
  const head = lines.slice(1, end)
    .filter((line) => !new RegExp(`^\\s*${name}\\s*:`, "i").test(line));
  const clean = String(value ?? "").trim();
  if (clean) {
    const after = head.findIndex((line) => /^\s*modified\s*:/i.test(line));
    if (after >= 0) head.splice(after + 1, 0, `${name}: ${clean}`);
    else head.unshift(`${name}: ${clean}`);
  }
  const out = ["---", ...head, "---", ""];
  return `${out.join("\n")}${body}`;
}

export function withFrontmatterDate(raw, fallbackDate) {
  return withNoteDates(raw, { created: fallbackDate });
}

export function sectionOf(relative) {
  const dir = path.posix.dirname(String(relative || "").replace(/\\/g, "/"));
  return dir === "." ? "" : dir;
}

export function sectionLabel(section) {
  return section ? section.split("/").join(" / ") : "Общие";
}

export function noteCategory(section) {
  return section ? `Заметки / ${section.split("/").join(" / ")}` : "Заметки";
}

export function parseNote(file, notesRoot = NOTES_RU_DIR) {
  notesRoot = typeof notesRoot === "string" ? notesRoot : NOTES_RU_DIR;
  const raw = fs.readFileSync(file, "utf8");
  const { fields, body: withoutFrontmatter } = parseFrontmatter(raw);
  const stat = fs.statSync(file);
  // A date pinned in YAML front matter wins so edits/rebuilds keep the original
  // creation date; fall back to birthtime/mtime only for legacy notes.
  const date = frontmatterDate(fields) || isoDate(stat.birthtimeMs) || isoDate(stat.mtimeMs) || "1970-01-01";
  const fileModified = isoDate(stat.mtimeMs) || date;
  const fmModified = frontmatterModified(fields);
  let modified = fmModified && fmModified >= date ? fmModified : fileModified;
  if (modified < date) modified = date;
  const status = frontmatterStatus(fields);
  const firstHeading = /^#\s+(.+)$/m.exec(withoutFrontmatter);
  const title = (firstHeading?.[1] || path.basename(file, ".md")).trim();
  const body = firstHeading ? withoutFrontmatter.replace(/^#\s+.+\n?/m, "") : withoutFrontmatter;
  const relative = noteRelative(file, notesRoot);
  const section = sectionOf(relative);
  const baseSlug = slugify(path.basename(file, ".md"));
  const slug = section ? `${slugify(section.replace(/\//g, "-"))}-${baseSlug}` : baseSlug;
  return {
    title,
    slug,
    date,
    modified,
    status,
    fields,
    relative,
    section,
    text: body.replace(/[#*`\[\]()>]/g, " ").replace(/\s+/g, " ").trim(),
    // Only the graph builder and the TiddlyWiki generator need the untouched
    // source (for [[links]], markdown syntax and backticked filenames); it is
    // never written into the public search metadata.
    rawBody: body,
    html: markdownToHtml(body),
  };
}
