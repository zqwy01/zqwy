#!/usr/bin/env node

// Prepare a release copy of dist/ for packagers.
//
// dist/ is the canonical site output; artifacts/ holds only packaging results.
// The copy uses hardlinks where possible (same filesystem), so the 545 MB of
// tracks are not duplicated on disk at this step. A packager such as
// electron-builder still materializes copies inside .deb — expected
// for the `full` profile.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(SCRIPT_DIR, "..", "..");
const DIST_DIR = path.join(PROJECT_DIR, "dist");
const ARTIFACTS_DIR = path.join(PROJECT_DIR, "artifacts");

const PROFILES = {
    // Full copy of the site, including src/tracks/ and the duplicate tracks for nested games.
    full: [],
    // Lightweight variant for APK/CI: music is fetched from the remote site.
    lite: ["src/tracks", "modules/game/src/tracks"],
};

const REQUIRED_FILES = [
    "index.html",
    "manifest.webmanifest",
    "sw.js",
    "data/build-info.json",
    "src/icons/icon-512.png",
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
        throw new Error(`Path must be inside ${ARTIFACTS_DIR}: ${resolved}`);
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

        // Symlinks should not appear in dist/, but resolve them to a regular file
        // just in case: packagers may not preserve symlinks.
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
            // EXDEV/EPERM — fall back to a regular copy.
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
        throw new Error(`Missing ${file}. Run npm run build first.`);
    }
    const info = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!info.version || !info.build) {
        throw new Error(`Invalid build-info.json: ${file}`);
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
        throw new Error(`Unknown profile: ${profile}. Available: ${Object.keys(PROFILES).join(", ")}`);
    }
    if (!fs.existsSync(distDir)) {
        throw new Error(`Missing ${distDir}. Run npm run build first.`);
    }
    if (!outDir) {
        throw new Error("outDir is not set");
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
        throw new Error(`Missing files in payload: ${missing.join(", ")}`);
    }

    if (profile === "full" && !fs.existsSync(path.join(payloadDir, "src", "tracks"))) {
        throw new Error("The full profile requires src/tracks/ in the payload");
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
            throw new Error(`Unknown argument: ${arg}`);
        }
    }
    if (!args.help && !Object.hasOwn(PROFILES, args.profile)) {
        throw new Error(`Unknown profile: ${args.profile}`);
    }
    return args;
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
        console.log("Usage: node scripts/packaging/prepare_release_payload.mjs [--profile full|lite] [--out <dir>]");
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
    console.log(`Profile:       ${result.profile}`);
    console.log(`Files:         ${result.stats.files} (${formatBytes(result.stats.bytes)})`);
    console.log(`Hardlink/copy: ${result.stats.linked}/${result.stats.copied}`);
    console.log(`Excluded:      ${result.stats.excluded}`);
    console.log(`Info:          ${infoFile}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
