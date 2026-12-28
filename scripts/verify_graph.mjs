#!/usr/bin/env node
/*
 * Проверка графа заметок после генерации: данные + все файлы движков.
 * Вызывается из build_dist.sh (dev) и из Docker-пайплайна (dist).
 *
 *   node scripts/verify_graph.mjs [dev|dist] [корень проекта]
 */
import fs from "node:fs";
import path from "node:path";

const target = process.argv[2] === "dist" ? "dist" : "dev";
const root = path.resolve(process.argv[3] || process.cwd());
const base = path.join(root, target);
// В dev и dist модуль wiki лежит по одному и тому же пути modules/wiki/.
const wiki = "modules/wiki/";
const problems = [];

function readJson(relative) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) {
    problems.push(`нет файла: ${target}/${relative}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    problems.push(`битый JSON: ${target}/${relative} (${error.message})`);
    return null;
  }
}

function requireFile(relative) {
  if (!fs.existsSync(path.join(base, relative))) {
    problems.push(`нет файла: ${target}/${relative}`);
  }
}

const data = readJson("data/note-graph.json");
if (data) {
  const nodes = Array.isArray(data.nodes) ? data.nodes : [];
  const links = Array.isArray(data.links) ? data.links : [];
  if (!nodes.length) problems.push("пустой список узлов");
  if (!links.length) problems.push("пустой список связей");
  if (!Array.isArray(data.categories) || !data.categories.length) {
    problems.push("нет категорий");
  }

  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length) problems.push("дублирующиеся id узлов");

  const degree = new Map(nodes.map((node) => [node.id, 0]));
  const kinds = new Set(["reference", "series", "similar"]);
  for (const [index, link] of links.entries()) {
    if (!ids.has(link.source) || !ids.has(link.target) || link.source === link.target) {
      problems.push(`связь ${index} указывает на неизвестный узел`);
      continue;
    }
    if (!kinds.has(link.kind)) {
      problems.push(`связь ${index} имеет неизвестный тип: ${link.kind}`);
    }
    degree.set(link.source, degree.get(link.source) + 1);
    degree.set(link.target, degree.get(link.target) + 1);
  }

  const isolated = [...degree.values()].filter((value) => value === 0).length;
  console.log(`Граф (${target}): ${nodes.length} узлов, ${links.length} связей, изолированных: ${isolated}`);
}

const dictionary = readJson("data/wiki-dictionary.json");
if (dictionary) {
  const words = Array.isArray(dictionary.words) ? dictionary.words : [];
  const graph = dictionary.graph || {};
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const links = Array.isArray(graph.links) ? graph.links : [];
  if (!words.length) problems.push("пустой словарь слов");
  const wordIds = new Set(words.map((word) => word.id));
  if (wordIds.size !== words.length) problems.push("дублирующиеся слова в словаре");
  words.forEach((word, index) => {
    if (word.id !== word.word || !word.word) problems.push(`слово ${index} имеет неверный id`);
    if (!Array.isArray(word.notes) || word.notes.length !== word.noteCount) {
      problems.push(`у слова «${word.word}» не совпадает список заметок`);
    }
    if (!(word.count >= word.noteCount)) problems.push(`у слова «${word.word}» неверная частота`);
    if (typeof word.stopWord !== "boolean") problems.push(`у слова «${word.word}» нет пометки стоп-слова`);
  });
  if (!Array.isArray(dictionary.notes) || !dictionary.notes.length) problems.push("нет метаданных заметок словаря");
  if (!nodes.length || !links.length) problems.push("пустой граф слов");
  if (!Array.isArray(graph.categories) || graph.categories.length < 2) problems.push("нет категорий графа слов");
  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length) problems.push("дублирующиеся id узлов графа слов");
  links.forEach((link, index) => {
    if (!ids.has(link.source) || !ids.has(link.target) || link.source === link.target) {
      problems.push(`связь слов ${index} указывает на неизвестный узел`);
    }
    if (link.kind !== "word") problems.push(`связь слов ${index} имеет неизвестный тип: ${link.kind}`);
  });
  console.log(`Словарь (${target}): ${words.length} слов, ${dictionary.stats?.occurrences || 0} вхождений; граф: ${nodes.length} узлов, ${links.length} связей`);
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
    problems.push(`нет ${label} в ${target}/${relative}`);
  }
}

function requireOrder(relative, first, second, label) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  if (text.indexOf(first) < 0 || text.indexOf(second) < text.indexOf(first)) {
    problems.push(`нет ${label} в ${target}/${relative}`);
  }
}

function forbidText(relative, needle, label) {
  const file = path.join(base, relative);
  if (!fs.existsSync(file)) return;
  if (fs.readFileSync(file, "utf8").includes(needle)) {
    problems.push(`${label} в ${target}/${relative}`);
  }
}

requireText(`${wiki}graph/index.html`, 'id="graphEngines"', "списка движков");
requireText(`${wiki}graph/index.html`, 'class="graph-engine-select-trigger"', "кнопки выбора движка");
requireText(`${wiki}graph/index.html`, 'class="graph-stage-actions"', "иконок управления на сцене");
requireText(`${wiki}graph/index.html`, 'data-action="fullscreen"', "кнопки полноэкранного режима на сцене");
requireText(`${wiki}graph/index.html`, 'data-action="details"', "кнопки карточки заметки на сцене");
requireText(`${wiki}graph/index.html`, "data-graph-bootstrap", "раннего списка движков");
requireText(`${wiki}graph/index.html`, "__zqwyGraphDataPromise", "раннего запроса данных графа");
requireText(`${wiki}graph/index.html`, 'type="module" async', "неблокирующего входа графа");
requireText(`${wiki}graph/index.html`, 'id="graphSectionFilter"', "фильтра разделов");
requireText(`${wiki}scripts/graph/ui.js`, "graph-engine-option", "опций с иконками движков");
requireText(`${wiki}scripts/graph/ui.js`, "graph-section-option", "списка разделов с фильтром");
requireText(`${wiki}scripts/graph/ui.js`, "is-upward", "ограничения списка разделов");
requireText(`${wiki}scripts/graph/ui.js`, "is-closing", "анимации закрытия карточки");
requireText(`${wiki}scripts/graph/ui.js`, "is-switching", "плавной смены карточки при прогулке");
requireText(`${wiki}scripts/graph/ui.js`, "graphEnginePopover", "управления поповерами на сцене");
/* Нижний инфо-блок (legend/status) намеренно убран из графа. */
requireText(`${wiki}graph/index.html`, 'id="graphSearchToggle"', "кнопки поиска на сцене");
requireText(`${wiki}scripts/graph/shared.js`, "tweenView", "плавного движения камеры между заметками");
requireText(`${wiki}scripts/graph/shared.js`, "withTimeout", "таймаутов сетевых операций графа");
requireText("scripts/menu/search.js", "indexPromise", "одного запроса индекса поиска");
requireText("scripts/menu/context.js", "catalogNotesGroup", "переводов группы заметок");
requireText("scripts/menu/context.js", "catalogDictionaryList", "переводов списка слов");

requireText("scripts/transition/navigation.js", "AbortController", "отмены зависшего перехода");
requireText(`${wiki}scripts/graph/core.js`, "switching", "анимации автоматических переходов");
requireText(`${wiki}scripts/graph/core.js`, "engineDisabled", "автоотключения движков");
requireText(`${wiki}scripts/graph/core.js`, "listenersBound", "однократного связывания событий графа");
requireText(`${wiki}scripts/graph/core.js`, "__zqwyGraphPendingEngine", "раннего выбора движка");
requireText(`${wiki}scripts/graph/core.js`, "window.__zqwyGraphDataPromise", "переиспользования данных первой загрузки");
requireText(`${wiki}scripts/graph/core.js`, '"details"', "открытия карточки кнопкой управления");
requireText(`${wiki}styles/graph.css`, "graph-details-in", "анимации открытия карточки заметки");
requireText(`${wiki}styles/graph.css`, "graph-details-out", "анимации закрытия карточки заметки");
requireText(`${wiki}styles/graph.css`, "graph-section-select-menu.is-upward", "списка разделов внутри панели");
requireText(`${wiki}styles/graph.css`, ".graph-section-options", "прокручиваемого списка разделов");
requireText(`${wiki}styles/graph.css`, "graph-detail-switch-in", "анимации смены карточки при прогулке");
forbidText("scripts/transition/events.js", "P.initialLoaderTimer = window.setTimeout", "лоадер первой загрузки");

requireText(`${wiki}dictionary/index.html`, 'data-dictionary-page', "страницы словаря");
requireText(`${wiki}dictionary/index.html`, 'id="dictionarySearch"', "поиска по словарю");
requireText(`${wiki}dictionary/index.html`, 'id="dictionaryDetailBody"', "панели использований слова");
requireText(`${wiki}dictionary/index.html`, 'id="dictionaryNoStopWords"', "опции «без стоп-слов»");
requireText(`${wiki}graph/index.html`, 'wiki-dictionary.json', "данных графа слов");
requireText(`${wiki}graph/index.html`, 'value="word"', "фильтра связей через слова");
requireText(`${wiki}graph/index.html`, 'id="graphDisplayGroup"', "фильтра отображения заметок и слов");
requireText(`${wiki}scripts/wiki-dictionary.js`, "zqwy:pagechange", "SPA-перехода словаря");
requireText(`${wiki}scripts/wiki-dictionary.js`, "__zqwyDictionaryDataPromise", "раннего запроса словаря");
requireText(`${wiki}scripts/graph/core.js`, "WORD_DATA_URL", "загрузки данных графа слов");
requireText(`${wiki}scripts/graph/core.js`, "__merged", "объединения графов заметок и слов");
requireText(`${wiki}scripts/graph/core.js`, "nodeKinds", "фильтра отображения типов узлов");
requireText(`${wiki}scripts/graph/ui.js`, "openWord", "ссылки на все использования слова");
requireText(`${wiki}scripts/graph/ui.js`, "relatedWords", "карточки слова");
requireText(`${wiki}scripts/obsidian.js`, "obsidianBacklinks", "обратных ссылок Obsidian");

const homePage = path.join(base, "index.html");
if (fs.existsSync(homePage)) {
  const menuText = fs.readFileSync(homePage, "utf8");
  const form = menuText.match(/<form id="site-settings-form"[\s\S]*?<\/form>/)?.[0] || "";
  const firstGroup = form.match(/<fieldset class="settings-group[^"]*">[\s\S]*?<\/fieldset>/)?.[0] || "";
  if (!firstGroup.includes('name="language"')) problems.push("язык не является первой настройкой сайта");

  const notesGroup = menuText.indexOf('data-toggle="cat-wiki-notes"');
  const dictionaryGroup = menuText.indexOf('data-toggle="cat-wiki-dictionary"');
  const dictionaryLink = menuText.indexOf('href="./modules/wiki/dictionary/"');
  if (
    notesGroup < 0 || dictionaryGroup < 0 || dictionaryLink < 0 ||
    notesGroup > dictionaryGroup || dictionaryGroup > dictionaryLink
  ) {
    problems.push("каталог должен содержать заметки и вложенный в них словарь");
  }
  if (menuText.includes('href="./modules/wiki/dictionary/graph/"')) {
    problems.push("пункт ./modules/wiki/dictionary/graph/ не должен оставаться в каталоге");
  }
  for (const href of ["./modules/wiki/zqwy/", "./modules/wiki/tiddlywiki/", "./modules/wiki/obsidian/", "./modules/wiki/graph/", "./modules/wiki/dictionary/"]) {
    if (!menuText.includes(`href="${href}"`)) problems.push(`пункт ${href} отсутствует в каталоге`);
  }
  for (const href of ["./modules/wiki/logseq/", "./modules/wiki/quartz/"]) {
    if (menuText.includes(`href="${href}"`)) problems.push(`нерабочий пункт ${href} остался в каталоге`);
  }
}

if (target === "dist") {
  const index = readJson("data/search-index.json");
  const items = Array.isArray(index?.items) ? index.items : [];
  if (!items.some((item) => item.path === "./modules/wiki/graph/")) {
    problems.push("страница графа отсутствует в поисковом индексе");
  }
}

if (problems.length) {
  console.error(`Проверка графа (${target}) не пройдена:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`Проверка графа (${target}): OK`);
