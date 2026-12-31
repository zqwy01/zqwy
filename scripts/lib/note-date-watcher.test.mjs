import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  isoDate,
  parseFrontmatter,
  withNoteDates,
} from "./notes-source.mjs";
import {
  normalizeTxtNoteFile,
  syncNoteDates,
  syncNoteFileDates,
  watchNoteDates,
} from "./note-date-watcher.mjs";

function tempNotesDir() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zqwy-note-watch-"));
  const notes = path.join(root, "src", "notes", "ru");
  fs.mkdirSync(notes, { recursive: true });
  return { root, notes };
}

async function waitFor(check, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error("timed out waiting for the watcher");
}

test("syncNoteFileDates adds creation and modification dates without looping", () => {
  const { root, notes } = tempNotesDir();
  const file = path.join(notes, "новая.md");
  try {
    fs.writeFileSync(file, "# Новая\n\nТекст\n");
    const first = syncNoteFileDates(file, { now: "2026-12-23" });
    assert.equal(first.changed, true);
    assert.equal(first.date, "2026-12-23");
    assert.equal(first.modified, "2026-12-23");
    assert.equal(first.content,
      "---\ncreated: 2026-12-23\nmodified: 2026-12-23\n---\n\n# Новая\n\nТекст\n");
    fs.writeFileSync(file, first.content);
    assert.equal(syncNoteFileDates(file, { now: "2026-12-24" }).changed, false);

    // Startup scan must not overwrite an older `modified` with the file's mtime.
    fs.writeFileSync(file, "---\ncreated: 2020-01-01\nmodified: 2020-02-02\n---\n# Старая\n");
    const scan = syncNoteDates({ notesDir: notes });
    assert.equal(scan.length, 0);
    assert.equal(parseFrontmatter(fs.readFileSync(file, "utf8")).fields.modified, "2020-02-02");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("translations inherit dates from the canonical RU note", () => {
  const { root, notes } = tempNotesDir();
  const ruFile = path.join(notes, "общая.md");
  const enFile = path.join(root, "src", "notes", "en", "общая.md");
  try {
    fs.mkdirSync(path.dirname(enFile), { recursive: true });
    fs.writeFileSync(ruFile, withNoteDates("# Общая\n", { created: "2020-01-01", modified: "2024-05-05" }));
    fs.writeFileSync(enFile, "---\ncreated: 2026-12-07\nmodified: 2026-12-07\n---\n# Common\n");
    const healed = syncNoteDates({ notesDir: path.join(root, "src", "notes") });
    assert.equal(healed.length, 1);
    assert.equal(healed[0].file, enFile);
    const fields = parseFrontmatter(fs.readFileSync(enFile, "utf8")).fields;
    assert.equal(fields.created, "2020-01-01");
    assert.equal(fields.modified, "2024-05-05");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("watchNoteDates heals new and edited notes and keeps creation date", async (t) => {
  const { root, notes } = tempNotesDir();
  const file = path.join(notes, "заметка.md");
  let healedCalls = 0;
  const watcher = watchNoteDates({
    notesDir: notes,
    debounceMs: 40,
    polling: true,
    pollMs: 30,
    onHealed: () => { healedCalls += 1; },
    onError: (error) => { throw error; },
  });
  t.after(() => watcher.close());
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  fs.writeFileSync(file, "# Заметка\n\nСоздана вручную\n");
  await waitFor(() => {
    const fields = parseFrontmatter(fs.readFileSync(file, "utf8")).fields;
    return fields.created && fields.modified ? fields : null;
  });
  const today = isoDate(Date.now());
  const created = parseFrontmatter(fs.readFileSync(file, "utf8")).fields;
  assert.equal(created.created, today);
  assert.equal(created.modified, today);
  assert.ok(healedCalls >= 1);

  // Edit the file from an external editor: creation date stays, modified updates.
  fs.writeFileSync(file, "---\ncreated: 2020-05-06\nmodified: 2020-05-06\n---\n# Заметка\n\nПравка\n");
  await waitFor(() => {
    const fields = parseFrontmatter(fs.readFileSync(file, "utf8")).fields;
    return fields.modified === today ? fields : null;
  });
  const edited = parseFrontmatter(fs.readFileSync(file, "utf8")).fields;
  assert.equal(edited.created, "2020-05-06");
  assert.equal(edited.modified, today);

  // Our own frontmatter writes must not trigger endless heal/rebuild cycles.
  await new Promise((resolve) => setTimeout(resolve, 250));
  const callsAfterQuiescence = healedCalls;
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(healedCalls, callsAfterQuiescence);
});

test("watchNoteDates.acknowledgeWrite keeps manual dates from editor writes", async (t) => {
  const { root, notes } = tempNotesDir();
  const file = path.join(notes, "ручная.md");
  let healedCalls = 0;
  const watcher = watchNoteDates({
    notesDir: notes,
    debounceMs: 20,
    polling: true,
    pollMs: 20,
    onHealed: () => { healedCalls += 1; },
  });
  t.after(() => watcher.close());
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const content = "---\ncreated: 2020-01-02\nmodified: 2020-01-02\nsection: animals\n---\n# Ручная\n";
  fs.writeFileSync(file, content);
  watcher.acknowledgeWrite(file, content);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(fs.readFileSync(file, "utf8"), content);
  assert.equal(healedCalls, 0);
});

test("normalizeTxtNoteFile converts .txt to .md without overwriting or touching binaries", () => {
  const { root, notes } = tempNotesDir();
  try {
    const txt = path.join(notes, "Текст.txt");
    fs.writeFileSync(txt, "# Текст\n\nСодержимое\n");
    const target = normalizeTxtNoteFile(txt);
    assert.equal(target, path.join(notes, "Текст.md"));
    assert.equal(fs.existsSync(txt), false);
    assert.equal(fs.readFileSync(target, "utf8"), "# Текст\n\nСодержимое\n");

    // An existing .md is never overwritten by a .txt with the same stem.
    const colliding = path.join(notes, "Текст.txt");
    fs.writeFileSync(colliding, "Другой текст\n");
    assert.equal(normalizeTxtNoteFile(colliding), null);
    assert.equal(fs.existsSync(colliding), true);

    // Binary content and non-.txt files are left untouched.
    const binary = path.join(notes, "образ.txt");
    fs.writeFileSync(binary, Buffer.from([0x68, 0x69, 0x00, 0x21]));
    assert.equal(normalizeTxtNoteFile(binary), null);
    assert.equal(normalizeTxtNoteFile(target), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("watchNoteDates converts dropped .txt notes to .md and heals dates once", async (t) => {
  const { root, notes } = tempNotesDir();
  const txtFile = path.join(notes, "Подкинутая.txt");
  const mdFile = path.join(notes, "Подкинутая.md");
  let healedCalls = 0;
  const watcher = watchNoteDates({
    notesDir: notes,
    debounceMs: 40,
    polling: true,
    pollMs: 30,
    onHealed: () => { healedCalls += 1; },
    onError: (error) => { throw error; },
  });
  t.after(() => watcher.close());
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  fs.writeFileSync(txtFile, "# Подкинутая\n\nЗаметка из txt\n");
  await waitFor(() => {
    if (!fs.existsSync(mdFile) || fs.existsSync(txtFile)) return null;
    const fields = parseFrontmatter(fs.readFileSync(mdFile, "utf8")).fields;
    return fields.created && fields.modified ? fields : null;
  });
  const fields = parseFrontmatter(fs.readFileSync(mdFile, "utf8")).fields;
  assert.equal(fields.created, isoDate(Date.now()));
  assert.ok(fs.readFileSync(mdFile, "utf8").includes("Заметка из txt"));
  assert.ok(healedCalls >= 1);

  // The watcher settles without converting again or rewriting in a loop.
  await new Promise((resolve) => setTimeout(resolve, 250));
  const settledCalls = healedCalls;
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(healedCalls, settledCalls);
  assert.equal(fs.existsSync(txtFile), false);
});

test("watchNoteDates converts existing .txt files at startup", async (t) => {
  const { root, notes } = tempNotesDir();
  const txtFile = path.join(notes, "старая.txt");
  const mdFile = path.join(notes, "старая.md");
  fs.writeFileSync(txtFile, "# Старая txt\n\nТекст\n");
  const watcher = watchNoteDates({
    notesDir: notes,
    debounceMs: 30,
    polling: true,
    pollMs: 30,
    onError: (error) => { throw error; },
  });
  t.after(() => watcher.close());
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  await waitFor(() => {
    if (!fs.existsSync(mdFile) || fs.existsSync(txtFile)) return null;
    return parseFrontmatter(fs.readFileSync(mdFile, "utf8")).fields.created;
  });
});
