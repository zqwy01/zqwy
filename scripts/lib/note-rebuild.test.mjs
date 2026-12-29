import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  PUBLISH_JOURNAL,
  computeNotesSourceVersion,
  createNoteRebuildManager,
  publishStagedOutputs,
  recoverInterruptedPublish,
} from "./note-rebuild.mjs";

function tempProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zqwy-rebuild-"));
  fs.mkdirSync(path.join(root, "src", "notes", "ru"), { recursive: true });
  fs.mkdirSync(path.join(root, "src", "notes", "en"), { recursive: true });
  return root;
}

function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function writeJson(file, value) {
  writeFile(file, `${JSON.stringify(value)}\n`);
}

function preparePublished(root, value) {
  const dev = path.join(root, "dev");
  writeFile(path.join(dev, "modules", "wiki", "zqwy", "index.html"), `index:${value}`);
  writeFile(path.join(dev, "modules", "wiki", "zqwy", "stale.html"), "stale");
  writeJson(path.join(dev, "data", "wiki-notes.json"), { notes: [{ value }] });
  writeJson(path.join(dev, "data", "note-graph.json"), { nodes: [{ value }], links: [] });
  writeJson(path.join(dev, "data", "wiki-dictionary.json"), { words: [{ value }] });
  writeJson(path.join(dev, "data", "search-index.json"), { items: [{ value }] });
}

function writeStaging(stagingDir, value) {
  const dev = path.join(stagingDir, "dev");
  writeFile(path.join(dev, "modules", "wiki", "zqwy", "index.html"), `index:${value}`);
  writeJson(path.join(dev, "data", "wiki-notes.json"), { notes: [{ value }] });
  writeJson(path.join(dev, "data", "note-graph.json"), { nodes: [{ value }], links: [] });
  writeJson(path.join(dev, "data", "wiki-dictionary.json"), { words: [{ value }] });
  writeJson(path.join(dev, "data", "search-index.json"), { items: [{ value }] });
}

function readPublished(root, relative) {
  return JSON.parse(fs.readFileSync(path.join(root, "dev", relative), "utf8"));
}

test("the source version accounts for content but excludes private notes", () => {
  const root = tempProject();
  const notes = path.join(root, "src", "notes");
  const note = path.join(notes, "ru", "a.md");
  writeFile(note, "# A\n\nпервая версия\n");
  const version = computeNotesSourceVersion(notes);

  writeFile(path.join(notes, "ru", "bio", "job", "private.md"), "# private\n");
  assert.equal(computeNotesSourceVersion(notes), version, "private bio/job notes must not be published");

  writeFile(note, "# A\n\nвторая версия\n");
  const changed = computeNotesSourceVersion(notes);
  assert.notEqual(changed, version, "changing markdown must change the version");

  writeFile(path.join(notes, "en", "a.md"), "# A\n\nsecond version\n");
  assert.notEqual(computeNotesSourceVersion(notes), changed, "translations are part of the version too");

  fs.rmSync(root, { recursive: true, force: true });
});

test("rapid saves rebuild sequentially and publish the latest version", async () => {
  const root = tempProject();
  const source = path.join(root, "src", "notes", "ru", "a.md");
  writeFile(source, "v1");
  preparePublished(root, "v0");
  const stagingRoot = path.join(root, ".cache", "note-rebuild");

  let firstRunStartedResolve;
  const firstRunStarted = new Promise((resolve) => { firstRunStartedResolve = resolve; });
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
  let runs = 0;
  let active = 0;
  let maxActive = 0;

  const stages = [{
    name: "fake",
    async run({ stagingDir }) {
      runs += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      try {
        if (runs === 1) {
          firstRunStartedResolve();
          await firstGate;
        }
        writeStaging(stagingDir, fs.readFileSync(source, "utf8"));
        return {};
      } finally {
        active -= 1;
      }
    },
  }];

  const manager = createNoteRebuildManager({
    projectRoot: root,
    stagingRoot,
    sourceVersion: () => fs.readFileSync(source, "utf8"),
    stages,
    logger: { warn() {} },
  });

  const first = manager.request("update");
  await firstRunStarted;
  writeFile(source, "v2");
  const second = manager.request("create");
  releaseFirst();

  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(maxActive, 1, "generators must not run in parallel");
  assert.equal(runs, 2, "stale staging is discarded, then a fresh build runs");
  assert.equal(firstResult.status, "published");
  assert.equal(firstResult.version, "v2");
  assert.equal(secondResult.version, "v2");
  assert.equal(firstResult.revision, secondResult.revision, "waiting requests share the same result");
  assert.deepEqual(readPublished(root, "data/wiki-notes.json").notes, [{ value: "v2" }]);
  assert.equal(fs.readFileSync(path.join(root, "dev", "modules", "wiki", "zqwy", "index.html"), "utf8"), "index:v2");
  assert.equal(
    fs.existsSync(path.join(root, "dev", "modules", "wiki", "zqwy", "stale.html")),
    false,
    "stale pages are removed only together with publishing the new directory",
  );
  assert.deepEqual(fs.readdirSync(stagingRoot), [], "staging is cleaned up after publishing");

  fs.rmSync(root, { recursive: true, force: true });
});

test("a generator failure does not publish partial state and the next attempt succeeds", async () => {
  const root = tempProject();
  const source = path.join(root, "src", "notes", "ru", "a.md");
  writeFile(source, "v1");
  preparePublished(root, "v0");
  const stagingRoot = path.join(root, ".cache", "note-rebuild");
  let fail = true;

  const stages = [{
    name: "notes+graph",
    async run({ stagingDir }) {
      if (fail) throw new Error("синтетическое падение генератора");
      writeStaging(stagingDir, fs.readFileSync(source, "utf8"));
      return {};
    },
  }];

  const manager = createNoteRebuildManager({
    projectRoot: root,
    stagingRoot,
    sourceVersion: () => fs.readFileSync(source, "utf8"),
    stages,
    logger: { warn() {} },
  });

  await assert.rejects(manager.request("update"), (error) => {
    assert.match(error.message, /notes\+graph/);
    assert.match(error.message, /синтетическое падение/);
    assert.equal(error.rebuild.status, "failed");
    assert.equal(error.rebuild.stage, "notes+graph");
    return true;
  });
  assert.deepEqual(readPublished(root, "data/wiki-notes.json").notes, [{ value: "v0" }]);
  assert.equal(fs.readFileSync(path.join(root, "dev", "modules", "wiki", "zqwy", "index.html"), "utf8"), "index:v0");
  assert.deepEqual(fs.readdirSync(stagingRoot), [], "failed staging is removed");

  fail = false;
  const result = await manager.request("update");
  assert.equal(result.status, "published");
  assert.deepEqual(readPublished(root, "data/wiki-notes.json").notes, [{ value: "v1" }]);

  fs.rmSync(root, { recursive: true, force: true });
});

test("incomplete staging is not published", async () => {
  const root = tempProject();
  const source = path.join(root, "src", "notes", "ru", "a.md");
  writeFile(source, "v1");
  preparePublished(root, "v0");

  const stages = [{
    name: "partial",
    async run({ stagingDir }) {
      writeJson(path.join(stagingDir, "dev", "data", "wiki-notes.json"), { notes: [] });
    },
  }];
  const manager = createNoteRebuildManager({
    projectRoot: root,
    stagingRoot: path.join(root, ".cache", "note-rebuild"),
    sourceVersion: () => fs.readFileSync(source, "utf8"),
    stages,
    logger: { warn() {} },
  });

  await assert.rejects(manager.request("update"), /Staging пересборки неполный/);
  assert.deepEqual(readPublished(root, "data/wiki-notes.json").notes, [{ value: "v0" }]);

  fs.rmSync(root, { recursive: true, force: true });
});

test("publication updates the pages directory and data consistently", () => {
  const root = tempProject();
  preparePublished(root, "old");
  const stagingDir = path.join(root, ".cache", "stage-manual");
  writeStaging(stagingDir, "new");

  publishStagedOutputs({ stagingDir, projectRoot: root });

  assert.equal(fs.readFileSync(path.join(root, "dev", "modules", "wiki", "zqwy", "index.html"), "utf8"), "index:new");
  assert.equal(fs.existsSync(path.join(root, "dev", "modules", "wiki", "zqwy", "stale.html")), false);
  assert.deepEqual(readPublished(root, "data/search-index.json").items, [{ value: "new" }]);
  assert.equal(fs.existsSync(stagingDir), false);

  fs.rmSync(root, { recursive: true, force: true });
});

test("an interrupted publish is rolled back using the journal and backup", () => {
  const root = tempProject();
  preparePublished(root, "old");
  const stagingDir = path.join(root, ".cache", "stage-crashed");
  const backupRoot = path.join(stagingDir, "backup");
  writeFile(
    path.join(stagingDir, PUBLISH_JOURNAL),
    `${JSON.stringify({
      version: "1",
      target: "dev",
      committed: false,
      dirs: [{ relative: "modules/wiki/zqwy", existed: true }],
      files: [{ relative: "data/wiki-notes.json", existed: true }],
    })}\n`,
  );
  writeFile(path.join(backupRoot, "modules", "wiki", "zqwy", "index.html"), "index:old");
  writeFile(path.join(backupRoot, "data", "wiki-notes.json"), JSON.stringify({ notes: [{ value: "old" }] }));
  // Simulate a crash after a partial replacement: dev/ already has the new files.
  writeFile(path.join(root, "dev", "modules", "wiki", "zqwy", "index.html"), "index:new");
  writeJson(path.join(root, "dev", "data", "wiki-notes.json"), { notes: [{ value: "new" }] });

  const result = recoverInterruptedPublish({ stagingDir, projectRoot: root });

  assert.equal(result.recovered, true);
  assert.equal(fs.readFileSync(path.join(root, "dev", "modules", "wiki", "zqwy", "index.html"), "utf8"), "index:old");
  assert.deepEqual(readPublished(root, "data/wiki-notes.json").notes, [{ value: "old" }]);
  assert.equal(fs.existsSync(stagingDir), false);

  fs.rmSync(root, { recursive: true, force: true });
});
