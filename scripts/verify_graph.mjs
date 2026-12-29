#!/usr/bin/env node
/*
 * Verification of the note graph after generation: data + all engine files.
 * Called from build_dist.sh (dev) and from the Docker pipeline (dist).
 *
 *   node scripts/verify_graph.mjs [dev|dist] [project root]
 */
import fs from "node:fs";
import path from "node:path";

const target = process.argv[2] === "dist" ? "dist" : "dev";
const root = path.resolve(process.argv[3] || process.cwd());
const base = path.join(root, target);
// In both dev and dist, the wiki module lives at the same path modules/wiki/.
const wiki = "modules/wiki/";
const problems = [];

function readJson(relative) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) {
    problems.push(`missing file: ${target}/${relative}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    problems.push(`broken JSON: ${target}/${relative} (${error.message})`);
    return null;
  }
}

function requireFile(relative) {
  if (!fs.existsSync(path.join(base, relative))) {
    problems.push(`missing file: ${target}/${relative}`);
  }
}

const data = readJson("data/note-graph.json");
if (data) {
  const nodes = Array.isArray(data.nodes) ? data.nodes : [];
  const links = Array.isArray(data.links) ? data.links : [];
  if (!nodes.length) problems.push("empty node list");
  if (!links.length) problems.push("empty link list");
  if (!Array.isArray(data.categories) || !data.categories.length) {
    problems.push("missing categories");
  }

  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length) problems.push("duplicate node ids");

  const degree = new Map(nodes.map((node) => [node.id, 0]));
  const kinds = new Set(["reference", "series", "similar"]);
  for (const [index, link] of links.entries()) {
    if (!ids.has(link.source) || !ids.has(link.target) || link.source === link.target) {
      problems.push(`link ${index} references an unknown node`);
      continue;
    }
    if (!kinds.has(link.kind)) {
      problems.push(`link ${index} has an unknown kind: ${link.kind}`);
    }
    degree.set(link.source, degree.get(link.source) + 1);
    degree.set(link.target, degree.get(link.target) + 1);
  }

  const isolated = [...degree.values()].filter((value) => value === 0).length;
  console.log(`Graph (${target}): ${nodes.length} nodes, ${links.length} links, isolated: ${isolated}`);
}

const dictionary = readJson("data/wiki-dictionary.json");
if (dictionary) {
  const words = Array.isArray(dictionary.words) ? dictionary.words : [];
  const graph = dictionary.graph || {};
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const links = Array.isArray(graph.links) ? graph.links : [];
  if (!words.length) problems.push("empty word dictionary");
  const wordIds = new Set(words.map((word) => word.id));
  if (wordIds.size !== words.length) problems.push("duplicate words in dictionary");
  words.forEach((word, index) => {
    if (word.id !== word.word || !word.word) problems.push(`word ${index} has an invalid id`);
    if (!Array.isArray(word.notes) || word.notes.length !== word.noteCount) {
      problems.push(`word "${word.word}" has a mismatched note list`);
    }
    if (!(word.count >= word.noteCount)) problems.push(`word "${word.word}" has an invalid count`);
    if (typeof word.stopWord !== "boolean") problems.push(`word "${word.word}" has no stop-word flag`);
  });
  if (!Array.isArray(dictionary.notes) || !dictionary.notes.length) problems.push("missing dictionary note metadata");
  if (!nodes.length || !links.length) problems.push("empty word graph");
  if (!Array.isArray(graph.categories) || graph.categories.length < 2) problems.push("missing word graph categories");
  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length) problems.push("duplicate word graph node ids");
  links.forEach((link, index) => {
    if (!ids.has(link.source) || !ids.has(link.target) || link.source === link.target) {
      problems.push(`word link ${index} references an unknown node`);
    }
    if (link.kind !== "word") problems.push(`word link ${index} has an unknown kind: ${link.kind}`);
  });
  console.log(`Dictionary (${target}): ${words.length} words, ${dictionary.stats?.occurrences || 0} occurrences; graph: ${nodes.length} nodes, ${links.length} links`);
}

for (const relative of [
  `${wiki}graph/index.html`,
  `${wiki}dictionary/index.html`,
  `${wiki}obsidian/index.html`,
  `${wiki}styles/graph.css`,
  `${wiki}styles/wiki-dictionary.css`,
  `${wiki}styles/obsidian.css`,
  `${wiki}scripts/wiki-dictionary.js`,
  `${wiki}scripts/obsidian.js`,
  `${wiki}scripts/graph.js`,
  `${wiki}scripts/graph/index.js`,
  `${wiki}scripts/graph/context.js`,
  `${wiki}scripts/graph/core.js`,
  `${wiki}scripts/graph/shared.js`,
  `${wiki}scripts/graph/ui.js`,
  `${wiki}scripts/graph/vendor.js`,
  `${wiki}scripts/graph/engines/canvas-force.js`,
  `${wiki}scripts/graph/engines/d3-force.js`,
  `${wiki}scripts/graph/engines/cytoscape.js`,
  `${wiki}scripts/graph/engines/orbit.js`,
  `${wiki}scripts/graph/engines/sigma.js`,
  `${wiki}scripts/graph/engines/vis.js`,
  `${wiki}scripts/graph/engines/jointjs.js`,
  `${wiki}scripts/graph/engines/force-graph.js`,
  `${wiki}scripts/graph/engines/springy.js`,
  `${wiki}scripts/graph/engines/3d-force-graph.js`,
  `${wiki}scripts/graph/engines/vis.js`,
  `${wiki}scripts/graph/engines/jointjs.js`,
  "scripts/vendor/vendor-manifest.json",
  "scripts/vendor/VENDOR.md",
  "scripts/vendor/d3-dispatch.min.js",
  "scripts/vendor/d3-quadtree.min.js",
  "scripts/vendor/d3-timer.min.js",
  "scripts/vendor/d3-force.min.js",
  "scripts/vendor/cytoscape.min.js",
  "scripts/vendor/sigma.min.js",
  "scripts/vendor/vis-network.min.js",
  "scripts/vendor/jquery.min.js",
  "scripts/vendor/underscore-min.js",
  "scripts/vendor/backbone-min.js",
  "scripts/vendor/joint.min.js",
  "scripts/vendor/force-graph.min.js",
  "scripts/vendor/springy.js",
  "scripts/vendor/3d-force-graph.min.js",
]) {
  requireFile(relative);
}

function requireText(relative, needle, label) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) return;
  if (!fs.readFileSync(file, "utf8").includes(needle)) {
    problems.push(`missing ${label} in ${target}/${relative}`);
  }
}

function requireOrder(relative, first, second, label) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  if (text.indexOf(first) < 0 || text.indexOf(second) < text.indexOf(first)) {
    problems.push(`missing ${label} in ${target}/${relative}`);
  }
}

function forbidText(relative, needle, label) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) return;
  if (fs.readFileSync(file, "utf8").includes(needle)) {
    problems.push(`unexpected ${label} in ${target}/${relative}`);
  }
}

requireText(`${wiki}graph/index.html`, 'id="graphEngines"', "engine list");
requireText(`${wiki}graph/index.html`, 'class="graph-engine-select-trigger"', "engine selection button");
requireText(`${wiki}graph/index.html`, 'class="graph-stage-actions"', "stage control icons");
requireText(`${wiki}graph/index.html`, 'data-action="fullscreen"', "stage fullscreen button");
requireText(`${wiki}graph/index.html`, 'data-action="details"', "stage note card button");
requireText(`${wiki}graph/index.html`, "data-graph-bootstrap", "early engine list");
requireText(`${wiki}graph/index.html`, "__zqwyGraphDataPromise", "early graph data request");
requireText(`${wiki}graph/index.html`, 'type="module" async', "non-blocking graph entry");
requireText(`${wiki}graph/index.html`, 'id="graphSectionFilter"', "section filter");
requireText(`${wiki}scripts/graph/ui.js`, "graph-engine-option", "engine options with icons");
requireText(`${wiki}scripts/graph/ui.js`, "graph-section-option", "filterable section list");
requireText(`${wiki}scripts/graph/ui.js`, "is-upward", "section list boundary");
requireText(`${wiki}scripts/graph/ui.js`, "is-closing", "card closing animation");
requireText(`${wiki}scripts/graph/ui.js`, "is-switching", "smooth card switching during a walk");
requireText(`${wiki}scripts/graph/ui.js`, "graphEnginePopover", "stage popover controls");
/* The bottom info block (legend/status) is intentionally removed from the graph. */
requireText(`${wiki}graph/index.html`, 'id="graphSearchToggle"', "stage search button");
requireText(`${wiki}scripts/graph/shared.js`, "tweenView", "smooth camera movement between notes");
requireText(`${wiki}scripts/graph/shared.js`, "withTimeout", "timeouts for graph network operations");
requireText("scripts/menu/search.js", "indexPromise", "single search index request");
requireText("scripts/menu/context.js", "catalogNotesGroup", "translations for the notes group");
requireText("scripts/menu/context.js", "catalogDictionaryList", "translations for the word list");

requireText("scripts/transition/navigation.js", "AbortController", "cancellation of a stuck transition");
requireText(`${wiki}scripts/graph/core.js`, "switching", "automatic transition animation");
requireText(`${wiki}scripts/graph/core.js`, "engineDisabled", "automatic engine disabling");
requireText(`${wiki}scripts/graph/core.js`, "listenersBound", "one-time binding of graph events");
requireText(`${wiki}scripts/graph/core.js`, "__zqwyGraphPendingEngine", "early engine selection");
requireText(`${wiki}scripts/graph/core.js`, "window.__zqwyGraphDataPromise", "reuse of first-load data");
requireText(`${wiki}scripts/graph/core.js`, '"details"', "opening the card via a control button");
requireText(`${wiki}styles/graph.css`, "graph-details-in", "note card opening animation");
requireText(`${wiki}styles/graph.css`, "graph-details-out", "note card closing animation");
requireText(`${wiki}styles/graph.css`, "graph-section-select-menu.is-upward", "section list inside the panel");
requireText(`${wiki}styles/graph.css`, ".graph-section-options", "scrollable section list");
requireText(`${wiki}styles/graph.css`, "graph-detail-switch-in", "card switching animation during a walk");
forbidText("scripts/transition/events.js", "P.initialLoaderTimer = window.setTimeout", "first-load loader");

requireText(`${wiki}dictionary/index.html`, 'data-dictionary-page', "dictionary page");
requireText(`${wiki}dictionary/index.html`, 'id="dictionarySearch"', "dictionary search");
requireText(`${wiki}dictionary/index.html`, 'id="dictionaryDetailBody"', "word usage panel");
requireText(`${wiki}dictionary/index.html`, 'id="dictionaryNoStopWords"', '"without stop words" option');
requireText(`${wiki}graph/index.html`, 'wiki-dictionary.json', "word graph data");
requireText(`${wiki}graph/index.html`, 'value="word"', "filtering links through words");
requireText(`${wiki}graph/index.html`, 'id="graphDisplayGroup"', "filter for displaying notes and words");
requireText(`${wiki}scripts/wiki-dictionary.js`, "zqwy:pagechange", "dictionary SPA transition");
requireText(`${wiki}scripts/wiki-dictionary.js`, "__zqwyDictionaryDataPromise", "early dictionary request");
requireText(`${wiki}scripts/graph/core.js`, "WORD_DATA_URL", "loading word graph data");
requireText(`${wiki}scripts/graph/core.js`, "__merged", "merging note and word graphs");
requireText(`${wiki}scripts/graph/core.js`, "nodeKinds", "filter for displaying node kinds");
requireText(`${wiki}scripts/graph/ui.js`, "openWord", "link to all uses of a word");
requireText(`${wiki}scripts/graph/ui.js`, "relatedWords", "word card");
requireText(`${wiki}scripts/obsidian.js`, "obsidianBacklinks", "Obsidian backlinks");

const homePage = path.join(base, "index.html");
if (fs.existsSync(homePage)) {
  const menuText = fs.readFileSync(homePage, "utf8");
  const form = menuText.match(/<form id="site-settings-form"[\s\S]*?<\/form>/)?.[0] || "";
  const firstGroup = form.match(/<fieldset class="settings-group[^"]*">[\s\S]*?<\/fieldset>/)?.[0] || "";
  if (!firstGroup.includes('name="language"')) problems.push("language is not the first site setting");

  const notesGroup = menuText.indexOf('data-toggle="cat-wiki-notes"');
  const dictionaryGroup = menuText.indexOf('data-toggle="cat-wiki-dictionary"');
  const dictionaryLink = menuText.indexOf('href="./modules/wiki/dictionary/"');
  if (
    notesGroup < 0 || dictionaryGroup < 0 || dictionaryLink < 0 ||
    notesGroup > dictionaryGroup || dictionaryGroup > dictionaryLink
  ) {
    problems.push("catalog must contain notes and the nested dictionary");
  }
  if (menuText.includes('href="./modules/wiki/dictionary/graph/"')) {
    problems.push("the ./modules/wiki/dictionary/graph/ item must not remain in the catalog");
  }
  for (const href of ["./modules/wiki/zqwy/", "./modules/wiki/tiddlywiki/", "./modules/wiki/obsidian/", "./modules/wiki/graph/", "./modules/wiki/dictionary/"]) {
    if (!menuText.includes(`href="${href}"`)) problems.push(`item ${href} is missing from the catalog`);
  }
  for (const href of ["./modules/wiki/logseq/", "./modules/wiki/quartz/"]) {
    if (menuText.includes(`href="${href}"`)) problems.push(`broken item ${href} remains in the catalog`);
  }
}

if (target === "dist") {
  const index = readJson("data/search-index.json");
  const items = Array.isArray(index?.items) ? index.items : [];
  if (!items.some((item) => item.path === "./modules/wiki/graph/")) {
    problems.push("graph page is missing from the search index");
  }
}

if (problems.length) {
  console.error(`Graph verification (${target}) failed:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`Graph verification (${target}): OK`);
