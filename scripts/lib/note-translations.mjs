#!/usr/bin/env node
/*
 * Optional EN/ET/DE/MYV/RU variants for notes.
 *
 * Canonical Russian notes live in src/notes/ru/ and define slugs, dates and
 * graph links. Translations live alongside them in src/notes/en/,
 * src/notes/et/ and src/notes/de/ with the same relative paths.
 * src/notes/i18n.json provides short titles and folder labels. Missing or
 * empty variants fall back to RU.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { markdownToHtml, sectionLabel, slugify } from "./notes-source.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const NOTES_ROOT = path.resolve(HERE, "../..", "src", "notes");
export const NOTES_I18N_ROOT = NOTES_ROOT; // compatibility export
export const NOTE_LANGUAGES = ["en", "et", "de", "myv", "ru"];
const INDEX_FILE = path.join(NOTES_ROOT, "i18n.json");
const LEGACY_INDEX_FILE = path.join(NOTES_ROOT, "..", "notes-i18n", "index.json");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export function loadNoteTranslationIndex() {
  const data = readJson(INDEX_FILE) || readJson(LEGACY_INDEX_FILE) || {};
  return {
    titles: data && typeof data.titles === "object" && data.titles ? data.titles : {},
    sections: data && typeof data.sections === "object" && data.sections ? data.sections : {},
  };
}

export function sectionTranslationKey(section) {
  const value = String(section || "").trim();
  return value ? (slugify(value.replace(/\//g, "-")) || "general") : "general";
}

/** Every section path plus its ancestors, so nested folders can be labelled. */
export function sectionPaths(section) {
  const parts = String(section || "").split("/").filter(Boolean);
  const out = [""];
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    out.push(current);
  }
  return out;
}

export function translatedSectionLabel(section, lang, index = loadNoteTranslationIndex()) {
  if (lang === "ru") return sectionLabel(section);
  return index.sections?.[String(section || "")]?.[lang] || sectionLabel(section);
}

function parseFrontmatter(raw) {
  const match = /^\s*---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(raw);
  if (!match) return { body: raw, fields: {} };
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
    if (!field) continue;
    fields[field[1].toLowerCase()] = field[2].trim().replace(/^["']|["']$/g, "");
  }
  return { body: raw.slice(match[0].length), fields };
}

function cleanText(body) {
  return body.replace(/[#*`\[\]()>]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Parse one language variant. `fallbackTitle` keeps the canonical RU title
 * when a translation has no explicit title/heading of its own.
 */
export function parseNoteVariant(raw, { fallbackTitle = "", indexTitle = "" } = {}) {
  const { body: withoutFrontmatter, fields } = parseFrontmatter(String(raw || ""));
  const heading = /^#\s+(.+)$/m.exec(withoutFrontmatter);
  const title = (fields.title || indexTitle || heading?.[1] || fallbackTitle || "").trim();
  const body = heading ? withoutFrontmatter.replace(heading[0], "") : withoutFrontmatter;
  const text = cleanText(body);
  // Front matter is metadata for search/titles, but note pages render it as
  // text; keep the original rendering in every language.
  const displaySource = heading ? raw.replace(heading[0], "") : raw;
  return {
    title,
    description: (fields.description || text.slice(0, 150)).trim(),
    text,
    body,
    html: markdownToHtml(displaySource),
  };
}

/**
 * Russian notes were moved under `it/` while their translations kept the older
 * relative paths. Try the canonical path first, then the pre-move aliases so
 * existing EN/ET/DE/MYV files keep resolving.
 */
export function translationRelativeCandidates(relative) {
  const value = String(relative || "").replace(/\\/g, "/");
  const candidates = [value];
  if (value.startsWith("it/")) candidates.push(value.slice("it/".length));
  if (value.startsWith("it/software/")) candidates.push(value.slice("it/software/".length));
  return [...new Set(candidates.filter(Boolean))];
}

function translationTitle(index, relative, lang) {
  for (const candidate of translationRelativeCandidates(relative)) {
    const title = index.titles?.[candidate]?.[lang];
    if (title) return title;
  }
  return "";
}

function noteLangFile(lang, relative) {
  return path.join(NOTES_ROOT, lang, relative);
}

function translationFile(lang, note) {
  for (const candidate of translationRelativeCandidates(note.relative)) {
    const file = noteLangFile(lang, candidate);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/**
 * Build a `{ ru, en, et, de, myv }` map for one note. Translation entries are null
 * when no translation file exists; callers fall back to the RU variant.
 */
export function loadNoteVariants(note, index = loadNoteTranslationIndex()) {
  const ruFile = note.file || noteLangFile("ru", note.relative);
  const rawRu = fs.readFileSync(ruFile, "utf8");
  const variants = {
    ru: parseNoteVariant(rawRu, { fallbackTitle: note.title || "" }),
    en: null,
    et: null,
    de: null,
    myv: null,
  };
  for (const lang of ["en", "et", "de", "myv"]) {
    const file = translationFile(lang, note);
    if (!file) continue;
    let raw;
    try { raw = fs.readFileSync(file, "utf8"); } catch { continue; }
    if (!raw.trim()) continue;
    variants[lang] = parseNoteVariant(raw, {
      fallbackTitle: note.title || "",
      indexTitle: translationTitle(index, note.relative, lang),
    });
  }
  return variants;
}

export function variantFor(variants, lang) {
  return variants?.[lang] || variants?.ru;
}
