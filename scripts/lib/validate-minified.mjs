#!/usr/bin/env node
/*
 * Validates the result of mandatory minification before replacing the source.
 *
 * It checks not only that the file is non-empty, but also that the output parses
 * with the same tool that produced it and does not lose key source constructs.
 * For HTML, closing tags are compared as well: this catches truncated output
 * that still happens to be formally valid HTML.
 */

import { readFile } from "node:fs/promises";
import process from "node:process";

import CleanCSS from "clean-css";
import { minify as htmlMinify } from "html-minifier-terser";
import { minify as terserMinify } from "terser";

const TOOLS = Object.freeze({
    js: "terser",
    css: "clean-css",
    html: "html-minifier-terser",
});

const HTML_OPTIONS = Object.freeze({
    collapseWhitespace: true,
    removeComments: true,
    removeRedundantAttributes: true,
    removeEmptyAttributes: true,
    useShortDoctype: true,
});

function parseArgs(argv) {
    const options = {};
    for (let index = 0; index < argv.length; index += 1) {
        const argument = argv[index];
        if (argument === "--kind" || argument === "--file" || argument === "--source" || argument === "--tool") {
            options[argument.slice(2)] = argv[index + 1];
            index += 1;
        } else {
            throw new Error(`unknown argument: ${argument}`);
        }
    }
    if (!TOOLS[options.kind] || typeof options.file !== "string" || !options.file) {
        throw new Error("usage: validate-minified.mjs --kind js|css|html --file PATH [--source PATH] [--tool NAME]");
    }
    return options;
}

async function tryParseJs(code, module) {
    const result = await terserMinify(code, {
        module,
        compress: false,
        mangle: false,
        format: { comments: false },
    });
    if (result?.error) {
        throw result.error instanceof Error
            ? result.error
            : new Error(result.error.message ?? String(result.error));
    }
    if (typeof result?.code !== "string" || !result.code.trim()) {
        throw new Error("empty JS parse result");
    }
}

async function validateJs(code) {
    // Terser CLI minifies both ESM and plain scripts. Module parsing rejects
    // `with`, which is allowed in a script, so try both modes.
    let moduleError;
    for (const module of [true, false]) {
        try {
            await tryParseJs(code, module);
            return;
        } catch (error) {
            moduleError ??= error;
        }
    }
    throw moduleError;
}

function assertBalancedCss(code) {
    let depth = 0;
    let quote = null;
    let inComment = false;

    for (let index = 0; index < code.length; index += 1) {
        const char = code[index];
        const next = code[index + 1];

        if (inComment) {
            if (char === "*" && next === "/") {
                inComment = false;
                index += 1;
            }
            continue;
        }
        if (quote) {
            if (char === "\\") {
                index += 1;
            } else if (char === quote) {
                quote = null;
            }
            continue;
        }
        if (char === "/" && next === "*") {
            inComment = true;
            index += 1;
            continue;
        }
        if (char === '"' || char === "'") {
            quote = char;
            continue;
        }
        if (char === "{") {
            depth += 1;
        } else if (char === "}") {
            depth -= 1;
            if (depth < 0) {
                throw new Error("unexpected '}' in CSS");
            }
        }
    }

    if (inComment) throw new Error("unterminated CSS comment");
    if (quote) throw new Error("unterminated CSS string");
    if (depth !== 0) throw new Error("unbalanced CSS braces");
}

function validateCss(code) {
    const result = new CleanCSS({ level: 0, returnPromise: false }).minify(code);
    if (result.errors?.length) {
        throw new Error(result.errors.map((error) => error.message ?? String(error)).join("; "));
    }
    assertBalancedCss(code);
    if (!result.styles?.trim()) {
        throw new Error("empty CSS parse result");
    }
}

function stripNonMarkup(html) {
    return html
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script\s*>)/gi, "$1$2")
        .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style\s*>)/gi, "$1$2");
}

function closingTags(html) {
    const tags = new Set();
    for (const match of stripNonMarkup(html).matchAll(/<\/([a-z][a-z0-9:-]*)\s*>/gi)) {
        tags.add(match[1].toLowerCase());
    }
    return tags;
}

async function validateHtml(code, source) {
    const result = await htmlMinify(code, HTML_OPTIONS);
    if (typeof result !== "string" || !result.trim()) {
        throw new Error("empty HTML parse result");
    }
    if (!source) return;

    const sourceTags = closingTags(source);
    const outputTags = closingTags(result);
    const missing = [...sourceTags].filter((tag) => !outputTags.has(tag));
    if (missing.length) {
        throw new Error(`утрачены завершающие теги: ${missing.join(", ")}`);
    }

    const sourceMarkup = stripNonMarkup(source);
    const outputMarkup = stripNonMarkup(result);
    for (const marker of ["<!doctype html>", "<html", "<head", "<body"]) {
        const pattern = new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        if (pattern.test(sourceMarkup) && !pattern.test(outputMarkup)) {
            throw new Error(`missing marker ${marker}`);
        }
    }
}

let options;
try {
    options = parseArgs(process.argv.slice(2));
    const code = await readFile(options.file, "utf8");
    if (!code.trim()) {
        throw new Error("output file is empty");
    }
    const source = options.source ? await readFile(options.source, "utf8") : null;

    if (options.kind === "js") {
        await validateJs(code);
    } else if (options.kind === "css") {
        validateCss(code);
    } else {
        await validateHtml(code, source);
    }
} catch (error) {
    const tool = options?.tool ?? TOOLS[options?.kind] ?? "minifier";
    const file = options?.file ?? "unknown file";
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Ошибка валидации [${tool}]: ${file}: ${message}`);
    process.exitCode = 1;
}
