#!/usr/bin/env node
/*
 * Builds the unified search index for site search.
 *
 * Sources:
 *   dev/modules/links/index.html — link cards (social networks and platforms)
 *   dev/modules/game/index.html  — game and game project cards
 *   dev/data/music-catalog.json — releases and tracks (created by build_music_catalog.mjs)
 *   dev/data/wiki-notes.json  — notes from src/notes/ (build_wiki_notes.mjs)
 *   dev/data/search-synonyms.json — RU/EN/ET word pairs for "tiktok = тикток" searching
 *
 * Output: dev/data/search-index.json in the format
 *   { generatedAt, synonyms, phrases, items: [{title, path, text, tags, category, type, keywords}] }
 *
 * Runs automatically from scripts/build_dist.sh and manually:
 *   node scripts/build_search_index.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSafe } from "./lib/write-file-safe.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const DEV = path.join(PROJECT, "dev");
// On rebuilds from the dev server, read fresh note metadata from staging,
// and other stable files from the published dev/. Write the index to staging
// as well: it reaches dev/ only together with the pages and graph.
const STAGE_DIR = String(process.env.ZQWY_REBUILD_STAGE || "").trim();
const OUTPUT_ROOT = STAGE_DIR ? path.join(path.resolve(STAGE_DIR), "dev") : DEV;
const LINKS_FILE = path.join(DEV, "modules", "links", "index.html");
const GAMES_FILE = path.join(DEV, "modules", "game", "index.html");
const CATALOG_FILE = path.join(DEV, "data", "music-catalog.json");
const NOTES_FILE = path.join(OUTPUT_ROOT, "data", "wiki-notes.json");
const SYNONYMS_FILE = path.join(DEV, "data", "search-synonyms.json");
const OUT_FILE = path.join(OUTPUT_ROOT, "data", "search-index.json");

function stripTags(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeAttr(value) {
  return stripTags(value);
}

/* ---------- searching tracks in RU/EN/ET ---------- */

/*
 * Track titles in the collection are mostly English. To make a track searchable
 * in Russian as well, add two kinds of keywords for each word:
 *   1) a human translation (`forest` → `лес`);
 *   2) transliteration (`agony` → `агони`), which covers titles like
 *     `Lilith`/`Agonia` when typed in Cyrillic.
 * The dictionary below covers frequently occurring words; for the rest,
 * transliteration does the job.
 */
const TRACK_WORD_RU = {
  alone: ["один", "одинокий"], agonia: ["агония"], agnosia: ["агнозия"],
  aleph: ["алеф"], algiz: ["алгиз"], all: ["всё"], and: ["и"],
  anti: ["анти"], apart: ["врозь"], aperture: ["диафрагма"],
  appendix: ["аппендикс"], arche: ["архе"], are: ["есть"],
  baby: ["малыш"], basis: ["основа"], beat: ["бит", "удар"],
  biela: ["белый"], bird: ["птица"], black: ["чёрный"],
  bladder: ["мочевой пузырь"], blizko: ["близко"], boha: ["бога"],
  bridge: ["мост"], broken: ["сломанный"], butterfly: ["бабочка"],
  candles: ["свечи"], cardiogram: ["кардиограмма"], change: ["перемена"],
  chemical: ["химический"], clovek: ["человек"], cluster: ["кластер"],
  codex: ["кодекс"], collapse: ["коллапс"], coma: ["кома"],
  compare: ["сравнение"], config: ["конфиг", "настройка"],
  conquest: ["завоевание"], cool: ["прохлада", "круто"],
  dark: ["тёмный", "тьма"], death: ["смерть"], defense: ["защита"],
  decomposition: ["разложение"], diaphragm: ["диафрагма"],
  digital: ["цифровой"], dino: ["динозавр"], disk: ["диск"],
  dream: ["сон", "мечта"], dreidel: ["дрейдель"], drill: ["дрель", "бур"],
  dusa: ["душа"], eight: ["восемь"], emotions: ["эмоции"],
  end: ["конец"], endorphin: ["эндорфин"], energy: ["энергия"],
  entity: ["сущность"], entrophy: ["энтропия"], esophagus: ["пищевод"],
  everything: ["всё"], exodus: ["исход"], forest: ["лес"],
  freedom: ["свобода"], from: ["из", "от"], fun: ["веселье"],
  functions: ["функции"], gall: ["желчь"], generator: ["генератор"],
  genome: ["геном"], get: ["получить"], glioma: ["глиома"],
  good: ["хороший"], heart: ["сердце"], hierarchy: ["иерархия"],
  hope: ["надежда"], horizons: ["горизонты"], horse: ["лошадь"],
  hours: ["часы"], human: ["человек"], hybrid: ["гибрид"],
  infinity: ["бесконечность"], information: ["информация"],
  instument: ["инструмент"], internet: ["интернет"], invasion: ["вторжение"],
  joker: ["джокер"], jupiter: ["юпитер"], kernel: ["ядро"],
  kidneys: ["почки"], last: ["последний"], level: ["уровень"],
  life: ["жизнь"], light: ["свет"], lilith: ["лилит"],
  liver: ["печень"], logical: ["логический"], lost: ["потерянный"],
  love: ["любовь"], lungs: ["лёгкие"], magpie: ["сорока"],
  meat: ["мясо"], meduzy: ["медузы"], mind: ["разум", "ум"],
  morning: ["утро"], motor: ["мотор"], nebesny: ["небесный"],
  neighbor: ["сосед"], networks: ["сети"], never: ["никогда"],
  night: ["ночь"], null: ["ноль", "пусто"], oil: ["нефть"],
  old: ["старый"], opinion: ["мнение"], organisation: ["организация"],
  other: ["другой"], out: ["outside", "выход"], ozone: ["озон"],
  pain: ["боль"], pancreas: ["поджелудочная"], panic: ["паника"],
  parasite: ["паразит"], petroleum: ["нефть"], piano: ["пианино"],
  plasma: ["плазма"], posledny: ["последний"], post: ["пост"],
  potato: ["картошка"], principle: ["принцип"], private: ["приватный"],
  proxy: ["прокси"], purim: ["пурим"], real: ["реальный"],
  realism: ["реализм"], rectum: ["прямая кишка"], research: ["исследование"],
  resistance: ["сопротивление"], rider: ["всадник"], road: ["дорога"],
  rock: ["скала", "рок"], rotten: ["гнилой"], ruins: ["руины"],
  saints: ["святые"], sand: ["песок"], second: ["второй"],
  shabbat: ["шаббат"], shifting: ["сдвиг"], shiny: ["блестящий"],
  skeleton: ["скелет"], small: ["маленький"], social: ["социальный"],
  space: ["космос", "пространство"], sphere: ["сфера"],
  spirituality: ["духовность"], spleen: ["селезёнка"],
  statement: ["утверждение"], stomach: ["желудок"], strike: ["удар"],
  sublime: ["возвышенное"], sugar: ["сахар"], sun: ["солнце"],
  survivor: ["выживший"], synthetic: ["синтетический"],
  tablet: ["таблетка", "скрижаль"], talking: ["разговор"],
  temple: ["храм"], tent: ["палатка"], textures: ["текстуры"],
  the: ["этот"], time: ["время"], token: ["токен"],
  traces: ["следы"], trachea: ["трахея"], trance: ["транс"],
  twelve: ["двенадцать"], umbrella: ["зонт"], urban: ["городской"],
  vector: ["вектор"], vein: ["вена"], vessel: ["сосуд"],
  video: ["видео"], virtual: ["виртуальный"], virus: ["вирус"],
  vojna: ["война"], mir: ["мир"], mier: ["мир"], walk: ["прогулка"], wall: ["стена"],
  warlock: ["колдун", "варлок"], whisper: ["шёпот"], winter: ["зима"],
  wither: ["увядание"], word: ["слово"], wrangle: ["борьба"],
  zemic: ["земик"], zqwy: ["зкуи", "зквай"],
};

/*
 * Phrases calqued from other languages that cannot be derived word by word.
 * `vojna a mier` is "War and Peace": `mier` on its own is not translated, and
 * transliteration yields "миер", so the whole phrase must be specified explicitly.
 * These groups do not enter `synonyms` (the group count stays the same), but are
 * published in the index as `phrases` so search can recognize such a phrase
 * within a longer sentence.
 */
const PHRASE_ALIASES = [
  {
    phrases: ["vojna a mier", "vojna i mir", "война и мир", "войну и мир", "war and peace"],
    keywords: ["vojna a mier", "vojna i mir", "война и мир", "войну и мир", "war and peace"],
  },
];

const LATIN_TO_CYRILLIC = [
  ["shch", "щ"], ["sch", "щ"], ["sh", "ш"], ["ch", "ч"], ["zh", "ж"],
  ["dz", "дз"], ["ai", "ай"], ["ei", "ей"], ["oo", "у"], ["ee", "и"],
  ["au", "ау"], ["ou", "у"], ["th", "т"], ["ph", "ф"],
  ["a", "а"], ["b", "б"], ["c", "к"], ["d", "д"], ["e", "е"], ["f", "ф"],
  ["g", "г"], ["h", "х"], ["i", "и"], ["j", "дж"], ["k", "к"], ["l", "л"],
  ["m", "м"], ["n", "н"], ["o", "о"], ["p", "п"], ["q", "к"], ["r", "р"],
  ["s", "с"], ["t", "т"], ["u", "у"], ["v", "в"], ["w", "в"], ["x", "кс"],
  ["y", "й"], ["z", "з"],
];

function normalizeWord(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

function transliterate(word) {
  let rest = String(word || "").toLowerCase();
  let result = "";
  while (rest) {
    const pair = LATIN_TO_CYRILLIC.find(([latin]) => rest.startsWith(latin));
    if (pair) {
      result += pair[1];
      rest = rest.slice(pair[0].length);
      continue;
    }
    if (/[0-9]/.test(rest[0])) { result += rest[0]; rest = rest.slice(1); continue; }
    result += rest[0];
    rest = rest.slice(1);
  }
  return result;
}

function musicKeywords(text) {
  const words = normalizeWord(text).split(/\s+/).filter(Boolean);
  const result = new Set();
  for (const word of words) {
    if (/^[a-z]+$/.test(word)) {
      result.add(transliterate(word));
      for (const ru of TRACK_WORD_RU[word] || []) result.add(normalizeWord(ru));
    } else {
      result.add(word);
    }
  }
  result.add(words.map((word) => (/^[a-z]+$/.test(word) ? transliterate(word) : word)).join(" "));
  const phrase = normalizeWord(text);
  for (const group of PHRASE_ALIASES) {
    if (!group.phrases.some((value) => normalizeWord(value) === phrase)) continue;
    for (const keyword of group.keywords) result.add(normalizeWord(keyword));
  }
  return [...result].filter(Boolean);
}

/* ---------- links from the /modules/links/ page ---------- */

function collectLinks() {
  const jsonFile = path.join(DEV, "data", "links.json");
  if (fs.existsSync(jsonFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
      const sections = Array.isArray(data?.sections) ? data.sections : [];
      const items = [];
      for (const section of sections) {
        const sectionId = String(section?.id || "").trim();
        const sectionTitle = stripTags(String(section?.title || sectionId));
        const links = Array.isArray(section?.items) ? section.items : [];
        for (const link of links) {
          const name = stripTags(String(link?.name || link?.title || ""));
          const href = decodeAttr(String(link?.href || link?.url || "").trim());
          if (!name || !href) continue;
          const host = (() => { try { return new URL(href).hostname; } catch { return ""; } })();
          const note = stripTags(String(link?.note || ""));
          items.push({
            title: name,
            path: href,
            text: `${sectionTitle} ${name} ${note} ${href}`.trim(),
            tags: [sectionId, host, String(link?.highlight || "").trim() ? "highlighted" : ""].filter(Boolean),
            category: "Ссылки",
            type: "link",
            keywords: [name, host, sectionTitle, note].filter(Boolean),
          });
        }
      }
      return items;
    } catch (error) {
      console.warn(`search-index: failed to read links.json: ${error.message}`);
    }
  }

  // Backward-compatible fallback for legacy static markup.
  const html = fs.readFileSync(LINKS_FILE, "utf8");
  const items = [];
  const sectionRe = /<section class="links-section" id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g;
  let section;
  while ((section = sectionRe.exec(html))) {
    const sectionId = section[1];
    const sectionBody = section[2];
    const titleMatch = sectionBody.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    const sectionTitle = stripTags(titleMatch ? titleMatch[1] : sectionId);
    const cardRe = /<a\s+class="link-card"\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let card;
    while ((card = cardRe.exec(sectionBody))) {
      const href = decodeAttr(card[1]);
      const body = card[2];
      const nameMatch = body.match(/<span class="link-name"[^>]*>([\s\S]*?)<\/span>/);
      const name = stripTags(nameMatch ? nameMatch[1] : href);
      const host = (() => { try { return new URL(href).hostname; } catch { return ""; } })();
      items.push({
        title: name,
        path: href,
        text: `${sectionTitle} ${name} ${href}`,
        tags: [sectionId, host].filter(Boolean),
        category: "Ссылки",
        type: "link",
        keywords: [name, host, sectionTitle].filter(Boolean),
      });
    }
  }
  return items;
}

/* ---------- games from the /modules/game/ page ---------- */

function collectGames() {
  if (!fs.existsSync(GAMES_FILE)) return [];
  const html = fs.readFileSync(GAMES_FILE, "utf8");
  const items = [];
  const sectionRe = /<section class="links-section" id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g;
  let section;
  while ((section = sectionRe.exec(html))) {
    const sectionId = section[1];
    const sectionBody = section[2];
    const titleMatch = sectionBody.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    const sectionTitle = stripTags(titleMatch ? titleMatch[1] : sectionId);
    const cardRe = /<a\s+class="game-card"\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let card;
    while ((card = cardRe.exec(sectionBody))) {
      const href = decodeAttr(card[1]);
      // href is relative to /modules/game/, but search results are opened from the
      // root, so make the path root-relative for the whole site.
      const rootPath = /^(?:https?:|mailto:|\/)/i.test(href)
        ? href
        : `./modules/game/${href.replace(/^\.\//, "")}`;
      const body = card[2];
      const titleMatch = body.match(/<span class="game-card-title"[^>]*>([\s\S]*?)<\/span>/);
      const descMatch = body.match(/<span class="game-card-desc"[^>]*>([\s\S]*?)<\/span>/);
      const title = stripTags(titleMatch ? titleMatch[1] : href);
      const description = stripTags(descMatch ? descMatch[1] : "");
      items.push({
        title,
        path: rootPath,
        text: `${sectionTitle} ${title} ${description}`,
        tags: ["игры", sectionId, "game"],
        category: "Игры",
        type: "game",
        keywords: [title, description, sectionTitle],
      });
    }
  }
  return items;
}

/* ---------- releases and tracks ---------- */

function collectTracks() {
  if (!fs.existsSync(CATALOG_FILE)) return [];
  const catalog = JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8"));
  const items = [];
  for (const album of catalog.albums || []) {
    // the release itself should also be searchable by title
    items.push({
      title: album.title,
      path: `./modules/music/#${encodeURIComponent(album.id)}`,
      text: `Релиз ${album.title} ${album.id}. ${album.tracks.length} треков.`,
      tags: ["музыка", "альбом", "релиз"],
      category: "Музыка",
      type: "album",
      keywords: [album.title, album.id, ...musicKeywords(album.title)],
    });
    album.tracks.forEach((track, index) => {
      items.push({
        title: track.title,
        path: `./modules/music/?album=${encodeURIComponent(album.id)}&track=${index}#${encodeURIComponent(album.id)}`,
        text: `${track.title} — ${album.title} (zqwy)`,
        tags: ["музыка", "трек", "песня", album.title],
        category: "Музыка",
        type: "track",
        keywords: [
          track.title, album.title, album.id,
          ...musicKeywords(track.title),
          ...musicKeywords(album.title),
        ],
      });
    });
  }
  return items;
}

/* ---------- notes from src/notes/ ---------- */

function collectNotes() {
  if (!fs.existsSync(NOTES_FILE)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(NOTES_FILE, "utf8"));
    const notes = Array.isArray(data?.notes) ? data.notes : [];
    // One result per note (stable path/dedupe key), with translated titles and
    // bodies folded into the searchable fields. The visible title stays the
    // canonical one so results do not change when the UI language changes.
    return notes.map((note) => {
      const extraTitles = ["en", "et", "de", "myv"].map((lang) => note.titleI18n?.[lang]).filter(Boolean);
      const extraTexts = ["en", "et", "de", "myv"].map((lang) => note.textI18n?.[lang]).filter(Boolean);
      const extraSections = ["en", "et", "de", "myv"].map((lang) => note.sectionI18n?.[lang]).filter(Boolean);
      return {
        ...note,
        alias: [note.alias, ...extraTitles].filter(Boolean).join(" "),
        text: [note.text, ...extraTexts].join(" "),
        keywords: [...(note.keywords || []), ...extraTitles, ...extraSections],
      };
    });
  } catch { return []; }
}

/* ---------- catalog pages ---------- */

const PAGES = [
  { title: "zqwy — поиск", path: "./", text: "Поиск по моим данным, каталог, настройки", tags: ["главная", "поиск"], keywords: ["zqwy поиск", "zqwy search", "home", "главная", "поиск", "search"] },
  { title: "zqwy — музыка", path: "./modules/music/", text: "Музыкальный плеер zqwy: релизы, эффекты, эквалайзер и запекание ремиксов", tags: ["музыка", "плеер"], keywords: ["zqwy музыка", "zqwy music", "music", "музыка", "плеер", "player", "альбомы", "треки", "ремикс", "эффекты"] },
  { title: "zqwy — музыка / платформы / bandcamp", path: "./modules/music/platforms/bandcamp/", text: "Статус загрузки релизов zqwy на Bandcamp: сколько загружено и готово к прослушиванию, сколько осталось залить", tags: ["музыка", "платформы", "bandcamp"], keywords: ["музыка платформы bandcamp", "music platforms bandcamp", "bandcamp статус", "bandcamp status", "загружено на bandcamp", "осталось загрузить", "uploaded", "remaining", "релизы", "треки"] },
  { title: "zqwy — музыка / платформы / soundclick", path: "./modules/music/platforms/soundclick/", text: "Статус загрузки треков zqwy на SoundClick: сколько песен уже доступно на SoundClick и сколько ещё осталось загрузить", tags: ["музыка", "платформы", "soundclick"], keywords: ["музыка платформы soundclick", "music platforms soundclick", "soundclick статус", "soundclick status", "загружено на soundclick", "осталось загрузить", "uploaded", "remaining", "песни", "треки"] },
  { title: "zqwy — радио", path: "./modules/radio/", text: "Круглосуточный музыкальный эфир zqwy: треки идут строго по фиксированной программе", tags: ["радио", "музыка", "эфир"], keywords: ["zqwy радио", "zqwy radio", "radio", "радио", "эфир", "broadcast", "music", "программа"] },
  { title: "zqwy — ссылки", path: "./modules/links/", text: "Все ссылки zqwy: соцсети, музыкальные площадки", tags: ["ссылки", "контакты"], keywords: ["zqwy ссылки", "zqwy links", "links", "ссылки", "соцсети", "платформы"] },
  { title: "zqwy — рисовать", path: "./photo/draw/", text: "Редактор рисунков: растровое и пиксельное рисование на холсте, сохранение PNG", tags: ["фото", "рисовать", "редактор"], keywords: ["zqwy рисовать", "zqwy draw", "draw", "рисовать", "редактор", "paint", "editor", "pixel", "пиксель", "холст"] },
  { title: "zqwy — wiki", path: "./modules/wiki/tiddlywiki/", text: "Текстовая информация в формате markdown", tags: ["вики", "текст"], keywords: ["zqwy wiki", "zqwy вики", "wiki", "вики", "markdown", "tiddlywiki"] },
  { title: "zqwy — заметки", path: "./modules/wiki/zqwy/", text: "Заметки zqwy в формате markdown из src/notes/", tags: ["заметки", "вики"], keywords: ["zqwy заметки", "zqwy notes", "zqwy", "заметки", "notes", "markdown"] },
  { title: "zqwy — граф заметок", path: "./modules/wiki/graph/", text: "Интерактивный граф связей между заметками: несколько движков, поиск, фильтры и прогулка по заметкам", tags: ["граф", "заметки"], keywords: ["zqwy граф", "zqwy notes graph", "graph", "граф", "заметки", "notes", "связи", "констелляция", "визуализация", "движки"] },
  { title: "TiddlyWiki", path: "./modules/wiki/tiddlywiki/", text: "База знаний TiddlyWiki", tags: ["вики"], keywords: ["tiddlywiki", "тиддливики"] },
  { title: "zqwy — obsidian", path: "./modules/wiki/obsidian/", text: "Заметки в стиле Obsidian: дерево разделов, предпросмотр, обратные ссылки и граф", tags: ["вики", "заметки"], keywords: ["zqwy obsidian", "obsidian", "обсидиан", "заметки", "backlinks"] },
  { title: "zqwy — словарь", path: "./modules/wiki/dictionary/", text: "Все уникальные слова из заметок: частота и все места использования каждого слова", tags: ["вики", "словарь"], keywords: ["zqwy словарь", "zqwy dictionary", "dictionary", "словарь", "слова", "частотность", "words"] },
  { title: "zqwy — граф заметок", path: "./modules/wiki/graph/", text: "Единый граф заметок и слов: связи, поиск, фильтры, разделы и движки визуализации", tags: ["граф", "заметки", "слова"], keywords: ["zqwy граф", "zqwy notes graph", "graph", "граф", "заметки", "notes", "слова", "words", "связи", "визуализация"] },
  { title: "zqwy — канбан", path: "./modules/wiki/kanban/", text: "Личная канбан-доска: заметки со статусом в frontmatter, колонки, перетаскивание", tags: ["вики", "канбан", "задачи"], keywords: ["zqwy kanban", "zqwy канбан", "kanban", "канбан", "доска", "задачи", "todo", "board", "tasks", "status", "frontmatter"] },
  { title: "Logseq", path: "./modules/wiki/logseq/", text: "База знаний Logseq", tags: ["вики"], keywords: ["logseq", "логсек"] },
  { title: "Quartz", path: "./modules/wiki/quartz/", text: "База знаний Quartz", tags: ["вики"], keywords: ["quartz", "кварц"] },
  { title: "zqwy — игры", path: "./modules/game/", text: "Игры и игровые проекты zqwy", tags: ["игры"], keywords: ["zqwy игры", "zqwy games", "game", "игры", "игра"] },
  { title: "Photo", path: "./photo/", text: "Фотографии", tags: ["фото"], keywords: ["photo", "фото", "фотографии"] },
  { title: "zqwy — прочее", path: "./modules/other/", text: "Другие инструменты zqwy: часы, мировое время, секундомер и таймер", tags: ["прочее", "инструменты"], keywords: ["other", "прочее", "muu", "sonstiges", "лия", "инструменты", "tools"] },
  { title: "zqwy — часы", path: "./modules/other/clock/", text: "Часы с часовыми поясами, мировое время, секундомер с кругами и таймер обратного отсчёта", tags: ["прочее", "часы", "таймер"], keywords: ["clock", "часы", "kell", "uhr", "часы", "world clock", "мировое время", "время", "time", "stopwatch", "секундомер", "стопер", "timer", "таймер", "countdown", "обратный отсчёт", "timezone", "часовой пояс"] },
];

const SETTINGS_ITEMS = [
  { id: "settings", title: "Settings", titleRu: "Настройки", path: "./?catalog=1&settings=1", keywords: ["settings", "настройки", "seaded", "einstellungen", "preferences", "опции", "options"] },
  { id: "settings-language", title: "Language", titleRu: "Язык", path: "./?catalog=1&settings=1", keywords: ["language", "язык", "keel", "sprache", "русский", "english", "eesti", "deutsch", "эрзянь"] },
  { id: "settings-theme", title: "Theme", titleRu: "Тема", path: "./?catalog=1&settings=1", keywords: ["theme", "тема", "teema", "design", "dark", "light", "system", "тёмная", "светлая", "системная"] },
  { id: "settings-palette", title: "Palette / Color", titleRu: "Палитра / Цвет", path: "./?catalog=1&settings=1", keywords: ["palette", "палитра", "color", "цвет", "värv", "farbe", "sepia", "nord", "forest", "ocean", "rose", "custom", "сепия", "лес", "океан", "роза", "hex", "пипетка"] },
  { id: "settings-animations", title: "Animations", titleRu: "Анимации", path: "./?catalog=1&settings=1", keywords: ["animations", "анимации", "motion", "движение", "animatsioonid", "animationen", "disable animations", "отключить анимации", "minimal", "минимум", "full", "максимум", "off", "отключены"] },
  { id: "settings-search", title: "Search settings", titleRu: "Настройки поиска", path: "./?catalog=1&settings=1", keywords: ["search", "поиск", "otsing", "suche", "remember query", "запоминать запрос"] },
  { id: "settings-graph-engines", title: "Graph engines", titleRu: "Движки графа", path: "./?catalog=1&settings=1", keywords: ["graph", "граф", "engine", "движок", "mootor", "d3", "cytoscape", "sigma", "vis", "joint", "force-graph", "springy", "3d"] },
  { id: "settings-menu-view", title: "Menu view", titleRu: "Вид меню", path: "./?catalog=1&settings=1", keywords: ["menu", "меню", "view", "вид", "vaade", "ansicht", "list", "cards", "large", "список", "карточки", "крупно"] },
];

/* ---------- build ---------- */

if (!fs.existsSync(LINKS_FILE)) {
  console.error(`Links page not found: ${LINKS_FILE}`);
  process.exit(1);
}
if (!fs.existsSync(GAMES_FILE)) {
  console.error(`Games page not found: ${GAMES_FILE}`);
  process.exit(1);
}

const synonyms = fs.existsSync(SYNONYMS_FILE)
  ? JSON.parse(fs.readFileSync(SYNONYMS_FILE, "utf8"))
  : [];

const settingsItems = SETTINGS_ITEMS.map((item) => ({
  title: item.titleRu || item.title,
  alias: item.title,
  path: `./?catalog=1&settings=1&setting=${item.id}`,
  text: (item.keywords || []).join(" "),
  tags: ["настройки", "settings"],
  keywords: item.keywords || [],
  category: "Настройки",
  type: "settings",
  id: item.id,
}));

const items = [
  ...PAGES.map((item) => ({ ...item, category: "Страницы", type: "page" })),
  ...settingsItems,
  ...collectNotes(),
  ...collectLinks(),
  ...collectGames(),
  ...collectTracks(),
];

const payload = {
  generatedAt: new Date().toISOString(),
  synonymGroups: synonyms.length,
  itemCount: items.length,
  synonyms,
  phrases: PHRASE_ALIASES.map((group) => group.phrases),
  items,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
writeFileSafe(OUT_FILE, `${JSON.stringify(payload)}\n`);

const sizeKb = Math.round(fs.statSync(OUT_FILE).size / 1024);
console.log(`Search index: ${items.length} entries, ${synonyms.length} synonym groups`);
console.log(`Written: ${path.relative(PROJECT, OUT_FILE)} (${sizeKb} KiB)`);
