#!/usr/bin/env node
/*
 * Verifies dev/scripts/vendor against dev/scripts/vendor/vendor-manifest.json.
 * Fails on: missing/extra files, metadata gaps, checksum/size mismatch,
 * duplicate basenames, or obvious orphan vendor JS files.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.resolve(process.argv[2] || process.cwd());
const vendorDir = path.join(root, "dev/scripts/vendor");
const manifestPath = path.join(vendorDir, "vendor-manifest.json");
const problems = [];

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function isVendorAsset(name) {
  // Manifest tracks distributable vendor assets. Docs are checked separately.
  return /\.(js|mjs|css|map|wasm)$/i.test(name);
}

if (!fs.existsSync(manifestPath)) {
  console.error(`vendor: missing manifest ${path.relative(root, manifestPath)}`);
  process.exit(1);
}

let manifest;
try {
  manifest = readJson(manifestPath);
} catch (error) {
  console.error(`vendor: invalid manifest JSON (${error.message})`);
  process.exit(1);
}

const libs = Array.isArray(manifest.libs) ? manifest.libs : null;
if (!libs) {
  console.error("vendor: manifest.libs must be an array");
  process.exit(1);
}

const seenFiles = new Set();
const seenPackages = new Set();
for (const [index, lib] of libs.entries()) {
  const where = `libs[${index}]`;
  for (const field of ["file", "package", "version", "license", "source", "usage", "sha256", "bytes"]) {
    if (lib[field] === undefined || lib[field] === null || lib[field] === "") {
      problems.push(`${where}: missing ${field}`);
    }
  }
  if (!lib.file) continue;
  if (seenFiles.has(lib.file)) problems.push(`${where}: duplicate file ${lib.file}`);
  seenFiles.add(lib.file);
  const pkgKey = `${lib.package}@${lib.version}`;
  if (seenPackages.has(pkgKey)) problems.push(`${where}: duplicate package/version ${pkgKey}`);
  seenPackages.add(pkgKey);

  const file = path.join(vendorDir, lib.file);
  if (!fs.existsSync(file)) {
    problems.push(`${where}: file not found dev/scripts/vendor/${lib.file}`);
    continue;
  }
  const buf = fs.readFileSync(file);
  const actualSize = buf.length;
  const actualHash = crypto.createHash("sha256").update(buf).digest("hex");
  if (lib.bytes !== actualSize) {
    problems.push(`${lib.file}: size mismatch (manifest ${lib.bytes}, actual ${actualSize})`);
  }
  if (lib.sha256 !== actualHash) {
    problems.push(`${lib.file}: sha256 mismatch (manifest ${lib.sha256}, actual ${actualHash})`);
  }
  if (typeof lib.version === "string" && !/[0-9]/.test(lib.version)) {
    problems.push(`${lib.file}: version looks invalid (${lib.version})`);
  }
  if (typeof lib.license === "string" && lib.license.trim().length < 2) {
    problems.push(`${lib.file}: license looks invalid`);
  }
  if (typeof lib.source === "string" && !/^https?:\/\//.test(lib.source)) {
    problems.push(`${lib.file}: source must be an http(s) URL`);
  }
}

const actualFiles = fs.readdirSync(vendorDir).filter(isVendorAsset).sort();
for (const name of actualFiles) {
  if (!seenFiles.has(name)) {
    problems.push(`unmanifested vendor asset: dev/scripts/vendor/${name}`);
  }
}
for (const name of seenFiles) {
  if (!actualFiles.includes(name) && !fs.existsSync(path.join(vendorDir, name))) {
    // already reported above
  }
}

// Check docs exist.
for (const doc of ["README.md", "VENDOR.md"]) {
  if (!fs.existsSync(path.join(vendorDir, doc))) {
    problems.push(`missing doc: dev/scripts/vendor/${doc}`);
  }
}

// README is the human entrypoint; detailed inventory lives in VENDOR.md + manifest.
const readme = fs.existsSync(path.join(vendorDir, "README.md"))
  ? fs.readFileSync(path.join(vendorDir, "README.md"), "utf8")
  : "";
if (readme && !readme.includes("vendor-manifest.json")) {
  problems.push("README.md must point to vendor-manifest.json");
}
const vendorMd = fs.existsSync(path.join(vendorDir, "VENDOR.md"))
  ? fs.readFileSync(path.join(vendorDir, "VENDOR.md"), "utf8")
  : "";
for (const lib of libs) {
  if (vendorMd && !vendorMd.includes(`\`${lib.file}\``)) {
    problems.push(`VENDOR.md missing entry for ${lib.file}`);
  }
}

// Sanity: dist vendor, when present, should not contain stale tracked copies that differ from dev manifest.
const distVendor = path.join(root, "dist/scripts/vendor");
if (fs.existsSync(distVendor)) {
  for (const lib of libs) {
    const distFile = path.join(distVendor, lib.file);
    if (!fs.existsSync(distFile)) continue; // dist may be partial
    const actualHash = sha256(distFile);
    if (actualHash !== lib.sha256) {
      problems.push(`dist/scripts/vendor/${lib.file} differs from manifest/dev (stale build artifact)`);
    }
  }
}

// Heuristic: every vendored JS asset should be referenced by source outside the vendor dir.
function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist" || entry.name === "artifacts" || entry.name === ".cache") continue;
      out.push(...walkFiles(full));
    } else if (entry.isFile()) out.push(full);
  }
  return out;
}
const sourceFiles = walkFiles(path.join(root, "dev")).filter((f) => !f.startsWith(vendorDir + path.sep));
const sourceBlob = sourceFiles
  .filter((f) => /\.(js|mjs|cjs|html|htm|css|json|yml|yaml|md|sh)$/i.test(f))
  .map((f) => {
    try { return fs.readFileSync(f, "utf8"); } catch { return ""; }
  })
  .join("\n");
for (const lib of libs) {
  if (!isVendorAsset(lib.file)) continue;
  const name = lib.file;
  // referenced by filename or by the manifest itself (manifest is source of truth)
  if (!sourceBlob.includes(name)) {
    problems.push(`${name}: not referenced by dev/ source (outside vendor dir) — remove it or wire it in`);
  }
}

console.log(`Vendor manifest: ${libs.length} libraries checked (${manifestPath.replace(root + path.sep, "")})`);
if (problems.length) {
  console.error(`Vendor verification failed (${problems.length}):`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
console.log("Vendor verification OK.");
