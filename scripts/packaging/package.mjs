#!/usr/bin/env node

// Packaging entry point: takes dist/, prepares a payload, and builds an artifact
// for the target platform: Linux .deb / .rpm or Windows .exe (NSIS).
// --out places the finished package and manifest into a flat directory for GitHub Releases.

import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    buildId,
    formatBytes,
    preparePayload,
    readBuildInfo,
} from "./prepare_release_payload.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(SCRIPT_DIR, "..", "..");
const ARTIFACTS_DIR = path.join(PROJECT_DIR, "artifacts");
const BUILDER_CLI = path.join(PROJECT_DIR, "node_modules", "electron-builder", "cli.js");

const DESCRIPTION = "Personal search portal: catalog, music, notes, and games.";

const TARGETS = {
    deb: { platform: "linux", builderTarget: "deb", ext: ".deb", os: "linux", tools: "ar and xz (binutils, xz-utils)" },
    rpm: { platform: "linux", builderTarget: "rpm", ext: ".rpm", os: "linux", tools: "rpmbuild (rpm) and xz-utils" },
    exe: { platform: "win", builderTarget: "nsis", ext: ".exe", os: null, tools: "electron-builder NSIS" },
};

function parseArgs(argv) {
    const args = { target: null, profile: "full", arch: "x64", out: null };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === "--target") args.target = argv[++i];
        else if (arg === "--profile") args.profile = argv[++i];
        else if (arg === "--arch") args.arch = argv[++i];
        else if (arg === "--out") args.out = path.resolve(argv[++i]);
        else if (arg === "--help" || arg === "-h") args.help = true;
        else throw new Error(`Unknown argument: ${arg}`);
    }
    if (!args.help && !args.target) {
        throw new Error(`Specify --target. Available: ${Object.keys(TARGETS).join(", ")}`);
    }
    if (args.target && !Object.hasOwn(TARGETS, args.target)) {
        throw new Error(`Unknown target ${args.target}. Available: ${Object.keys(TARGETS).join(", ")}`);
    }
    return args;
}

function sha256(file) {
    return new Promise((resolve, reject) => {
        const hash = createHash("sha256");
        const stream = fs.createReadStream(file);
        stream.on("data", (chunk) => hash.update(chunk));
        stream.on("end", () => resolve(hash.digest("hex")));
        stream.on("error", reject);
    });
}

function run(command, args, options, logStream) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            stdio: ["ignore", "pipe", "pipe"],
            ...options,
        });

        const tee = (chunk, stream) => {
            stream.write(chunk);
            logStream.write(chunk);
        };
        child.stdout.on("data", (chunk) => tee(chunk, process.stdout));
        child.stderr.on("data", (chunk) => tee(chunk, process.stderr));
        child.on("error", reject);
        child.on("close", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`${command} exited with code ${code}`));
        });
    });
}

function writeStage(stageDir, version, iconFile) {
    fs.mkdirSync(path.join(stageDir, "assets"), { recursive: true });
    fs.copyFileSync(path.join(SCRIPT_DIR, "electron", "main.js"), path.join(stageDir, "main.js"));
    fs.copyFileSync(iconFile, path.join(stageDir, "assets", "icon.png"));

    fs.writeFileSync(
        path.join(stageDir, "package.json"),
        `${JSON.stringify(
            {
                name: "zqwy-desktop",
                productName: "ZQWY",
                version,
                private: true,
                description: DESCRIPTION,
                author: "zqwy",
                license: "MIT",
                homepage: "https://zqwy01.github.io/zqwy/",
                desktopName: "ZQWY",
                main: "main.js",
            },
            null,
            2,
        )}\n`,
    );

    return path.join(stageDir, "assets", "icon.png");
}

function writeBuilderConfig(configFile, { stageDir, payloadDir, outputDir, version, build, arch, iconFile, target }) {
    const spec = TARGETS[target];
    const config = {
        appId: "com.zqwy.desktop",
        productName: "ZQWY",
        directories: {
            buildResources: path.join(stageDir, "assets"),
            output: outputDir,
        },
        files: ["main.js", "package.json"],
        extraResources: [{ from: payloadDir, to: "dist" }],
        electronVersion: JSON.parse(
            fs.readFileSync(path.join(PROJECT_DIR, "node_modules", "electron", "package.json"), "utf8"),
        ).version,
        artifactName: `zqwy_${version}-b${build}_\${arch}.\${ext}`,
        asar: true,
        publish: null,
    };

    if (spec.platform === "linux") {
        config.linux = {
            category: "Utility",
            maintainer: "zqwy",
            icon: iconFile,
            syncDesktopName: true,
            target: [{ target: spec.builderTarget, arch: [arch] }],
        };
        config.deb = {
            maintainer: "zqwy",
            description: DESCRIPTION,
        };
    } else {
        config.win = {
            icon: iconFile,
            target: [{ target: spec.builderTarget, arch: [arch] }],
        };
    }

    fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
}

function inspectDeb(debFile) {
    if (process.platform !== "linux") return null;
    try {
        const control = execFileSync("dpkg-deb", ["-I", debFile], {
            encoding: "utf8",
            maxBuffer: 4 * 1024 * 1024,
        });
        const contents = execFileSync("dpkg-deb", ["-c", debFile], {
            encoding: "utf8",
            maxBuffer: 64 * 1024 * 1024,
        });

        const field = (name) => control.match(new RegExp(`^\\s*${name}:\\s*(.+)$`, "m"))?.[1] || null;
        return {
            package: field("Package"),
            version: field("Version"),
            architecture: field("Architecture"),
            installedSize: field("Installed-Size"),
            files: contents.trim().split("\n").length,
        };
    } catch (error) {
        // dpkg-deb may be missing in a minimal image; the .deb itself is still
        // valid since the builder already verified its creation.
        return { available: false, error: error.message };
    }
}

function inspectRpm(rpmFile) {
    if (process.platform !== "linux") return null;
    try {
        const info = execFileSync("rpm", ["-qip", rpmFile], {
            encoding: "utf8",
            maxBuffer: 4 * 1024 * 1024,
        });
        const field = (name) => info.match(new RegExp(`^${name}\\s*:\\s*(.+)$`, "m"))?.[1] || null;
        return {
            package: field("Name"),
            version: field("Version"),
            architecture: field("Architecture"),
            installedSize: field("Size"),
        };
    } catch (error) {
        return { available: false, error: error.message };
    }
}

function findArtifact(outputDir, ext, version, build) {
    const names = fs
        .readdirSync(outputDir)
        .filter((name) => name.endsWith(ext) && !name.includes("__uninstaller"))
        .sort();
    const preferred = names.find((name) => name.startsWith(`zqwy_${version}-b${build}_`));
    const chosen = preferred || names[0];
    return chosen ? path.join(outputDir, chosen) : null;
}

async function buildPackage({ info, target, profile, arch, out }) {
    const spec = TARGETS[target];
    if (spec.os && process.platform !== spec.os) {
        throw new Error(`${target} builds are supported only on ${spec.os}; requires ${spec.tools}`);
    }
    if (!fs.existsSync(BUILDER_CLI)) {
        throw new Error(`electron-builder not found: ${BUILDER_CLI}. Run npm install.`);
    }

    const id = buildId(info);
    const artifactDir = path.join(ARTIFACTS_DIR, id);
    const platformDir = path.join(artifactDir, spec.platform);
    const logsDir = path.join(artifactDir, "logs");
    const stageDir = path.join(artifactDir, "electron", `${spec.platform}-${arch}-${target}`);
    const resourcesDir = path.join(stageDir, "resources");
    const configFile = path.join(stageDir, "builder.config.json");
    const iconFile = path.join(PROJECT_DIR, "dist", "src", "icons", "icon-512.png");

    // electron-builder reuses <platform>-unpacked and may leave files from a previous
    // build there (for example, duplicate tracks). Clear the entire output.
    fs.rmSync(platformDir, { recursive: true, force: true });
    fs.mkdirSync(platformDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });

    // Do not include the duplicate tracks for nested games in the package: main.js redirects
    // /modules/game/src/tracks/ → /src/tracks/. The original dist/ is left unchanged.
    const payloadDir = path.join(resourcesDir, "dist");
    const payload = preparePayload({
        profile,
        outDir: payloadDir,
        extraExcludes: ["modules/game/src/tracks"],
    });

    const stagedIcon = writeStage(stageDir, info.version, iconFile);
    writeBuilderConfig(configFile, {
        stageDir,
        payloadDir,
        outputDir: platformDir,
        version: info.version,
        build: info.build,
        arch,
        iconFile: stagedIcon,
        target,
    });

    const logFile = path.join(logsDir, `package-${target}-${arch}.log`);
    const logStream = fs.createWriteStream(logFile, { flags: "a" });

    const env = {
        ...process.env,
        ELECTRON_CACHE: path.join(PROJECT_DIR, ".cache", "electron"),
        ELECTRON_BUILDER_CACHE: path.join(PROJECT_DIR, ".cache", "electron-builder"),
    };

    console.log(`Building ${target}: ${id} (${profile}, ${arch})`);
    console.log(`Log: ${logFile}`);

    try {
        await run(
            process.execPath,
            [
                BUILDER_CLI,
                `--${spec.platform}`,
                spec.builderTarget,
                `--${arch}`,
                "--publish",
                "never",
                "--config",
                configFile,
            ],
            { cwd: stageDir, env },
            logStream,
        );
    } finally {
        await new Promise((resolve) => logStream.end(resolve));
    }

    const artifactFile = findArtifact(platformDir, spec.ext, info.version, info.build);
    if (!artifactFile) {
        throw new Error(`Package ${spec.ext} not found in ${platformDir}. See log: ${logFile}`);
    }

    const stat = fs.statSync(artifactFile);
    const manifest = {
        id,
        target,
        profile,
        arch,
        createdAt: new Date().toISOString(),
        buildInfo: info,
        payload: {
            files: payload.stats.files,
            bytes: payload.stats.bytes,
            humanSize: formatBytes(payload.stats.bytes),
            hardlinked: payload.stats.linked,
            copied: payload.stats.copied,
            excludes: payload.excludes,
        },
        artifact: {
            path: path.relative(ARTIFACTS_DIR, artifactFile),
            size: stat.size,
            humanSize: formatBytes(stat.size),
            sha256: await sha256(artifactFile),
            ...(target === "deb" ? { dpkg: inspectDeb(artifactFile) } : {}),
            ...(target === "rpm" ? { rpm: inspectRpm(artifactFile) } : {}),
        },
        log: path.relative(ARTIFACTS_DIR, logFile),
        notes: [
            "Package is not signed (GPG / Authenticode are not configured).",
            "macOS .dmg and Android .apk are not implemented yet.",
        ],
    };

    const manifestFile = path.join(artifactDir, `manifest-${target}.json`);
    fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    if (target === "deb") {
        fs.copyFileSync(manifestFile, path.join(artifactDir, "manifest.json"));
    }

    console.log("");
    console.log(`Artifact:   ${artifactFile}`);
    console.log(`Size:       ${formatBytes(stat.size)}`);
    console.log(`SHA256:     ${manifest.artifact.sha256}`);
    console.log(`Manifest:   ${manifestFile}`);

    if (out) {
        fs.mkdirSync(out, { recursive: true });
        const outArtifact = path.join(out, path.basename(artifactFile));
        const outManifest = path.join(out, `manifest-${target}.json`);
        fs.copyFileSync(artifactFile, outArtifact);
        fs.copyFileSync(manifestFile, outManifest);
        console.log(`Release output: ${outArtifact}`);
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
        console.log(
            "Usage: node scripts/packaging/package.mjs --target deb|rpm|exe " +
                "[--profile full|lite] [--arch x64] [--out <dir>]",
        );
        return;
    }
    await buildPackage({
        info: readBuildInfo(),
        target: args.target,
        profile: args.profile,
        arch: args.arch,
        out: args.out,
    });
}

main().catch((error) => {
    console.error(`Packaging error: ${error.message}`);
    process.exitCode = 1;
});
