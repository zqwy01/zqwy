// Main process for the ZQWY desktop wrapper.
//
// The site is intentionally opened via a local HTTP server, not via file://:
// JSON fetches, ES modules, and audio Range requests require http(s).
// The server listens only on 127.0.0.1, so the app is not exposed externally.

const { app, BrowserWindow, session, shell } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = process.env.ZQWY_DIST_DIR
    ? path.resolve(process.env.ZQWY_DIST_DIR)
    : path.join(process.resourcesPath, "dist");

// build_dist.sh duplicates tracks into modules/game/src/tracks for nested games. In the .deb
// this duplicate is excluded from resources (otherwise +545 MB), so the server redirects
// such requests to the main tracks directory.
const NESTED_TRACKS = "/modules/game/src/tracks/";

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".oga": "audio/ogg",
    ".opus": "audio/ogg",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".zip": "application/zip",
};

function resolveFile(urlPath) {
    let decoded;
    try {
        decoded = decodeURIComponent(urlPath);
    } catch {
        return null;
    }
    if (decoded.includes("\0")) return null;

    if (decoded.startsWith(NESTED_TRACKS)) {
        decoded = `/src/tracks/${decoded.slice(NESTED_TRACKS.length)}`;
    }

    const relative = decoded.replace(/^\/+/, "");
    const target = path.resolve(ROOT, relative);
    if (target !== ROOT && !target.startsWith(`${ROOT}${path.sep}`)) return null;
    return target;
}

function sendError(res, status, message) {
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(message);
}

function serveFile(req, res, file) {
    fs.stat(file, (statError, stat) => {
        if (statError || !stat.isFile()) {
            sendError(res, 404, "Not found");
            return;
        }

        const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
        const headers = {
            "Content-Type": type,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-cache",
        };

        const range = req.headers.range;
        if (!range) {
            res.writeHead(200, { ...headers, "Content-Length": stat.size });
            if (req.method === "HEAD") {
                res.end();
                return;
            }
            fs.createReadStream(file).pipe(res);
            return;
        }

        const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
        if (!match || (!match[1] && !match[2])) {
            res.writeHead(416, { ...headers, "Content-Range": `bytes */${stat.size}` });
            res.end();
            return;
        }

        let start = match[1] ? Number(match[1]) : Math.max(0, stat.size - Number(match[2]));
        let end = match[2] && match[1] ? Number(match[2]) : stat.size - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
            res.writeHead(416, { ...headers, "Content-Range": `bytes */${stat.size}` });
            res.end();
            return;
        }
        end = Math.min(end, stat.size - 1);

        res.writeHead(206, {
            ...headers,
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Content-Length": end - start + 1,
        });
        if (req.method === "HEAD") {
            res.end();
            return;
        }
        fs.createReadStream(file, { start, end }).pipe(res);
    });
}

function handleRequest(req, res) {
    let url;
    try {
        url = new URL(req.url, "http://127.0.0.1");
    } catch {
        sendError(res, 400, "Bad request");
        return;
    }

    const file = resolveFile(url.pathname);
    if (!file) {
        sendError(res, 403, "Forbidden");
        return;
    }

    fs.stat(file, (error, stat) => {
        if (!error && stat.isDirectory()) {
            if (!url.pathname.endsWith("/")) {
                res.writeHead(301, { Location: `${url.pathname}/${url.search}` });
                res.end();
                return;
            }
            serveFile(req, res, path.join(file, "index.html"));
            return;
        }
        serveFile(req, res, file);
    });
}

function startServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer(handleRequest);
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            app.on("before-quit", () => server.close());
            resolve(port);
        });
    });
}

async function disableWebServiceWorker() {
    const webSession = session.defaultSession;

    // The PWA layer registers sw.js on its own. It is not needed in the desktop wrapper:
    // app updates are delivered with a new package. Registration errors are
    // handled gracefully in dev/scripts/pwa.js.
    webSession.webRequest.onBeforeRequest(
        { urls: ["*://*/sw.js"] },
        (details, callback) => callback({ cancel: true }),
    );

    // As a precaution, remove registrations left over from previous runs of the same profile.
    try {
        const registrations = await webSession.serviceWorkers.getAll();
        for (const registration of registrations) {
            await webSession.serviceWorkers.unregister(registration.scope);
        }
    } catch {
        // The API may be unavailable; the registry block above is already sufficient.
    }
}

function createWindow(port) {
    const window = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 480,
        minHeight: 400,
        title: "ZQWY",
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,
        },
    });

    window.setMenuBarVisibility(false);
    window.loadURL(`http://127.0.0.1:${port}/?native=1`);

    window.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/.test(url)) shell.openExternal(url);
        return { action: "deny" };
    });
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on("second-instance", () => {
        const [window] = BrowserWindow.getAllWindows();
        if (!window) return;
        if (window.isMinimized()) window.restore();
        window.focus();
    });

    app.whenReady().then(async () => {
        await disableWebServiceWorker();
        const port = await startServer();
        console.log(`[zqwy] local server: http://127.0.0.1:${port}/`);
        createWindow(port);

        app.on("activate", () => {
            if (BrowserWindow.getAllWindows().length === 0) createWindow(port);
        });
    });

    app.on("window-all-closed", () => {
        if (process.platform !== "darwin") app.quit();
    });
}
