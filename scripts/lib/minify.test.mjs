import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
    chmodSync,
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));
const minifyScript = join(projectRoot, "scripts/minify_dist.sh");
const fakeTemplate = join(projectRoot, "scripts/lib/fixtures/fake-minifier.sh");
const tempDirs = [];

after(() => {
    for (const dir of tempDirs) {
        rmSync(dir, { recursive: true, force: true });
    }
});

function makeTempDir(prefix) {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

function makeFakeTools() {
    const dir = makeTempDir("zqwy-minify-tools-");
    const tools = {};
    for (const name of ["terser", "cleancss", "html-minifier-terser"]) {
        const path = join(dir, name);
        copyFileSync(fakeTemplate, path);
        chmodSync(path, 0o755);
        tools[name] = path;
    }
    return tools;
}

function writeFixture(dist, files) {
    for (const [name, content] of Object.entries(files)) {
        const path = join(dist, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
    }
}

function runStage({ files, dist = makeTempDir("zqwy-minify-dist-"), jobs = "2", cache = "0", cacheDir, env = {} }) {
    writeFixture(dist, files);
    const tools = makeFakeTools();
    const result = spawnSync("bash", [minifyScript], {
        cwd: projectRoot,
        encoding: "utf8",
        env: {
            ...process.env,
            DIST_DIR: dist,
            BUILD_JOBS: jobs,
            MINIFY_CACHE: cache,
            MINIFY_CACHE_DIR: cacheDir ?? makeTempDir("zqwy-minify-cache-"),
            TERSER: tools.terser,
            CLEANCSS: tools.cleancss,
            HTML_MINIFIER: tools["html-minifier-terser"],
            ...env,
        },
    });
    return { result, dist };
}

function statusMessage(result) {
    return `status=${result.status}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`;
}

function readFixture(dist, files) {
    return Object.fromEntries(
        Object.keys(files).map((name) => [name, readFileSync(join(dist, name), "utf8")]),
    );
}

function findFiles(dir, predicate) {
    if (!existsSync(dir)) return [];
    const found = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
            found.push(...findFiles(path, predicate));
        } else if (entry.isFile() && predicate(entry.name)) {
            found.push(path);
        }
    }
    return found;
}

function findTempOutputs(dist) {
    return findFiles(dist, (name) => name.endsWith(".min.tmp"));
}

function findCacheFiles(cacheDir, extension) {
    return findFiles(cacheDir, (name) => name.endsWith(extension));
}

test("terser: a worker failure stops minification and preserves the sources", () => {
    const files = {
        "scripts/a.js": "const a = 1;\n",
        "scripts/b.js": "const b = 2;\n",
        "scripts/c.js": "const c = 3;\n",
    };
    const { result, dist } = runStage({
        files,
        jobs: "2",
        env: {
            FAKE_FAIL_TOOL: "terser",
            FAKE_FAIL_CONTENT: "const = ;",
            FAKE_STDERR: "fake terser crashed",
        },
    });

    assert.notEqual(result.status, 0, statusMessage(result));
    assert.match(result.stderr, /terser/);
    assert.match(result.stderr, /scripts\/(?:a|b|c)\.js/);
    assert.match(result.stderr, /кодом 1/);
    assert.deepEqual(readFixture(dist, files), files);
    assert.deepEqual(findTempOutputs(dist), []);
});

test("clean-css: empty output does not replace a non-empty source", () => {
    const files = { "styles/main.css": "a { color: red; }\n" };
    const { result, dist } = runStage({ files, jobs: "1", env: { FAKE_MODE: "empty" } });

    assert.notEqual(result.status, 0, statusMessage(result));
    assert.match(result.stderr, /clean-css/);
    assert.match(result.stderr, /styles\/main\.css/);
    assert.match(result.stderr, /пустой output/);
    assert.deepEqual(readFixture(dist, files), files);
    assert.deepEqual(findTempOutputs(dist), []);
});

test("html-minifier: corrupt output does not replace the source", () => {
    const files = {
        "pages/index.html": "<!doctype html><html><head><title>x</title></head><body><main>hi</main><script>const a = 1;</script></body></html>\n",
    };
    const { result, dist } = runStage({
        files,
        jobs: "1",
        env: {
            FAKE_MODE: "corrupt",
            FAKE_CORRUPT_CONTENT: "<!doctype html><html><body>truncated",
        },
    });

    assert.notEqual(result.status, 0, statusMessage(result));
    assert.match(result.stderr, /html-minifier-terser/);
    assert.match(result.stderr, /pages\/index\.html/);
    assert.match(result.stderr, /валидац|утрачены завершающие теги/);
    assert.deepEqual(readFixture(dist, files), files);
    assert.deepEqual(findTempOutputs(dist), []);
});

test("a corrupt cache entry is discarded and the file is re-minified", () => {
    const files = { "scripts/cache.js": "const original = 1;\n" };
    const cacheDir = makeTempDir("zqwy-minify-cache-");
    const logPath = join(makeTempDir("zqwy-minify-log-"), "tools.log");
    const env = { FAKE_LOG: logPath };

    const first = runStage({ files, cache: "1", cacheDir, env });
    assert.equal(first.result.status, 0, statusMessage(first.result));

    const cacheFiles = findCacheFiles(cacheDir, ".js");
    assert.equal(cacheFiles.length, 1);
    writeFileSync(cacheFiles[0], "const = ;\n");

    const secondDist = makeTempDir("zqwy-minify-dist-");
    const second = runStage({ files, dist: secondDist, cache: "1", cacheDir, env });
    assert.equal(second.result.status, 0, statusMessage(second.result));
    assert.match(second.result.stderr, /Повреждённый кэш \[terser\]: scripts\/cache\.js/);

    const logLines = readFileSync(logPath, "utf8").trim().split("\n");
    assert.ok(logLines.length >= 2, `expected re-minification, log: ${logLines.join(", ")}`);
    assert.equal(readFileSync(join(secondDist, "scripts/cache.js"), "utf8"), "const minified = 1;");
    assert.equal(readFileSync(cacheFiles[0], "utf8"), "const minified = 1;");
});
