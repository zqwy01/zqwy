#!/usr/bin/env node
/*
 * Creates dev/data/build-info.json — version data for the "Build version" item
 * in the site settings.
 *
 * Sources:
 *   package.json          — human-readable project version;
 *   scripts/.build-number — monotonic build number (incremented by 1);
 *   git HEAD              — short commit hash (may be absent in Docker);
 *   BUILD_VERSION         — version override for CI: export BUILD_VERSION=...
 *   BUILD_NUMBER          — external build number for CI/Docker (counter untouched);
 *   run date              — build timestamp.
 *
 * Runs automatically from scripts/build_dist.sh and manually:
 *   node scripts/build_version.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { writeFileSafe } from "./lib/write-file-safe.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const PACKAGE_FILE = path.join(PROJECT, "package.json");
const COUNTER_FILE = path.join(HERE, ".build-number");
const OUT_FILE = path.join(PROJECT, "dev", "data", "build-info.json");

const pkg = JSON.parse(fs.readFileSync(PACKAGE_FILE, "utf8"));
const version = process.env.BUILD_VERSION || pkg.version || "0.0.0";

/*
 * The build number is the single source of truth in scripts/.build-number.
 * A normal run increments it by 1 and saves it, so the number grows with every
 * `npm run build`. In CI/Docker the number can be supplied via BUILD_NUMBER:
 * in that case the counter file is not changed (a build inside the image cannot
 * write to the host), and the number is set externally.
 */
function nextBuildNumber() {
  const external = process.env.BUILD_NUMBER;
  if (external !== undefined && external !== "") {
    const value = Number(external);
    if (!Number.isInteger(value) || value < 1) {
      throw new Error("BUILD_NUMBER must be an integer greater than zero");
    }
    return value;
  }

  let current = 0;
  try {
    const parsed = Number(fs.readFileSync(COUNTER_FILE, "utf8").trim());
    if (Number.isInteger(parsed) && parsed >= 0) current = parsed;
  } catch {
    // First build: the file does not exist yet or is unreadable — start from zero.
  }

  const value = current + 1;
  writeFileSafe(COUNTER_FILE, `${value}\n`);
  return value;
}

const build = nextBuildNumber();

let commit = "";
try {
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: PROJECT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  // .git is excluded from the Docker build context — a version without a hash
  // is still perfectly valid there.
}

const info = {
  version,
  build,
  commit: commit || null,
  label: commit ? `v${version} · #${build} · ${commit}` : `v${version} · #${build}`,
  builtAt: new Date().toISOString(),
};

writeFileSafe(OUT_FILE, `${JSON.stringify(info, null, 2)}\n`);
console.log(`Build info: ${info.label} (${info.builtAt})`);
