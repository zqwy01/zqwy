#!/usr/bin/env node

// Подготовка_release-копии dist/ для упаковщиков.
//
// dist/ — канонический вывод сайта, artifacts/ — только результат упаковки.
// Копия делает hardlink там, где это возможно (той же файловой системы), поэтому
// 545 МБ треков не дублируются на диске на этом шаге. Упаковщик вроде
// electron-builder всё равно материализирует копии внутри .deb — это ожидаемо
// для профиля `full`.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(SCRIPT_DIR, "..", "..");
const DIST_DIR = path.join(PROJECT_DIR, "dist");
const ARTIFACTS_DIR = path.join(PROJECT_DIR, "artifacts");

const PROFILES = {
    // Полная копия сайта, включая src/tracks/ и дубль треков для вложенных игр.
    full: [],
    // Легковесный вариант для APK/CI: музыка подтягивается с удалённого сайта.
    lite: ["src/tracks", "modules/game/src/tracks"],
};

const REQUIRED_FILES = [
    "index.html",
    "manifest.webmanifest",
    "sw.js",
    "data/build-info.json",
    "assets/icons/icon-512.png",
];

function normalizeRel(rel) {
    return rel.split(path.sep).join("/");
}

function isExcluded(rel, excludes) {
    return excludes.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`));
}

function assertInsideArtifacts(target) {
    const resolved = path.resolve(target);
    if (resolved !== ARTIFACTS_DIR && !resolved.startsWith(`${ARTIFACTS_DIR}${path.sep}`)) {
        throw new Error(`Путь должен находиться внутри ${ARTIFACTS_DIR}: ${resolved}`);
    }
}

function copyTree(srcDir, destDir, relBase, excludes, stats) {
    fs.mkdirSync(destDir, { recursive: true });

    for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (isExcluded(rel, excludes)) {
            stats.excluded += 1;
            continue;
        }

        const source = path.join(srcDir, entry.name);
        const target = path.join(destDir, entry.name);

        if (entry.isDirectory()) {
            copyTree(source, target, rel, excludes, stats);
            continue;
        }

        // Символьные ссылки в dist/ появиться не должны, но на всякий случай
        // резолвим их в обычный файл: упаковщики могут не preserve symlinks.
        const realSource = entry.isSymbolicLink()
            ? path.resolve(path.dirname(source), fs.readlinkSync(source))
            : source;

        if (!fs.existsSync(realSource) || !fs.statSync(realSource).isFile()) {
            stats.excluded += 1;
            continue;
        }

        try {
            fs.linkSync(realSource, target);
            stats.linked += 1;
        } catch {
            // EXDEV/EPERM — обычное копирование.
            fs.copyFileSync(realSource, target);
            stats.copied += 1;
        }

        stats.files += 1;
        stats.bytes += fs.statSync(realSource).size;
    }
}

export function readBuildInfo(projectDir = PROJECT_DIR) {
    const file = path.join(projectDir, "dev", "data", "build-info.json");
    if (!fs.existsSync(file)) {
        throw new Error(`Нет ${file}. Сначала выполните npm run build.`);
    }
    const info = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!info.version || !info.build) {
        throw new Error(`Некорректный build-info.json: ${file}`);
    }
    return info;
}

export function buildId(info) {
    const commit = String(info.commit || "unknown").replace(/[^a-zA-Z0-9_-]/g, "");
    return `v${info.version}-b${info.build}-${commit}`;
}

export function preparePayload({
    profile = "full",
    outDir,
    distDir = DIST_DIR,
    extraExcludes = [],
} = {}) {
    if (!Object.hasOwn(PROFILES, profile)) {
        throw new Error(`Неизвестный профиль: ${profile}. Доступно: ${Object.keys(PROFILES).join(", ")}`);
    }
    if (!fs.existsSync(distDir)) {
        throw new Error(`Нет ${distDir}. Сначала выполните npm run build.`);
    }
    if (!outDir) {
        throw new Error("Не задан outDir");
    }
    assertInsideArtifacts(outDir);

    const excludes = [...new Set([...PROFILES[profile], ...extraExcludes])];
    fs.rmSync(outDir, { recursive: true, force: true });

    const stats = { files: 0, bytes: 0, linked: 0, copied: 0, excluded: 0 };
    copyTree(distDir, outDir, "", excludes, stats);

    const verified = verifyPayload(outDir, profile);
    return { profile, excludes, outDir, stats, verified };
}

export function verifyPayload(payloadDir, profile = "full") {
    const missing = REQUIRED_FILES.filter((rel) => {
        const file = path.join(payloadDir, rel);
        return !fs.existsSync(file) || fs.statSync(file).size === 0;
    });
    if (missing.length) {
        throw new Error(`В payload отсутствуют файлы: ${missing.join(", ")}`);
    }

    if (profile === "full" && !fs.existsSync(path.join(payloadDir, "src", "tracks"))) {
        throw new Error("Профиль full требует src/tracks/ в payload");
    }

    const info = JSON.parse(fs.readFileSync(path.join(payloadDir, "data", "build-info.json"), "utf8"));
    return { buildInfo: info, missing: [] };
}

export function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    const units = ["KiB", "MiB", "GiB"];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function parseArgs(argv) {
    const args = { profile: "full", out: null };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === "--profile") {
            args.profile = argv[++i];
        } else if (arg === "--out") {
            args.out = path.resolve(argv[++i]);
        } else if (arg === "--help" || arg === "-h") {
            args.help = true;
        } else {
            throw new Error(`Неизвестный аргумент: ${arg}`);
        }
    }
    if (!args.help && !Object.hasOwn(PROFILES, args.profile)) {
        throw new Error(`Неизвестный профиль: ${args.profile}`);
    }
    return args;
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
        console.log("Использование: node scripts/packaging/prepare_release_payload.mjs [--profile full|lite] [--out <каталог>]");
        return;
    }

    const info = readBuildInfo();
    const outDir = args.out || path.join(ARTIFACTS_DIR, buildId(info), `payload-${args.profile}`);
    const result = preparePayload({ profile: args.profile, outDir });

    fs.mkdirSync(path.dirname(outDir), { recursive: true });
    const infoFile = path.join(path.dirname(outDir), `payload-${args.profile}.json`);
    fs.writeFileSync(
        infoFile,
        `${JSON.stringify(
            {
                id: buildId(info),
                profile: result.profile,
                excludes: result.excludes,
                stats: result.stats,
                buildInfo: result.verified.buildInfo,
                createdAt: new Date().toISOString(),
            },
            null,
            2,
        )}\n`,
    );

    console.log(`Payload:       ${outDir}`);
    console.log(`Профиль:       ${result.profile}`);
    console.log(`Файлов:        ${result.stats.files} (${formatBytes(result.stats.bytes)})`);
    console.log(`Hardlink/copy: ${result.stats.linked}/${result.stats.copied}`);
    console.log(`Исключено:     ${result.stats.excluded}`);
    console.log(`Информация:    ${infoFile}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
