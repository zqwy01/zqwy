import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VENDOR_DIR = path.join(ROOT, "dev/scripts/vendor");
const MANIFEST = path.join(VENDOR_DIR, "vendor-manifest.json");

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

test("vendor manifest covers actual vendor assets", () => {
  const manifest = readJson(MANIFEST);
  assert.equal(manifest.schema, 1);
  assert.ok(Array.isArray(manifest.libs) && manifest.libs.length > 0);

  const actual = fs.readdirSync(VENDOR_DIR).filter((name) => /\.(js|mjs|css|map|wasm)$/i.test(name)).sort();
  const listed = manifest.libs.map((lib) => lib.file).sort();
  assert.deepEqual(listed, actual);

  for (const lib of manifest.libs) {
    for (const field of ["file", "package", "version", "license", "source", "usage", "sha256", "bytes"]) {
      assert.ok(lib[field], `${lib.file || "?"} missing ${field}`);
    }
    const buf = fs.readFileSync(path.join(VENDOR_DIR, lib.file));
    assert.equal(lib.bytes, buf.length);
    assert.equal(lib.sha256, crypto.createHash("sha256").update(buf).digest("hex"));
    assert.match(lib.source, /^https?:\/\//);
    assert.match(lib.version, /[0-9]/);
  }
});
