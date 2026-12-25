#!/usr/bin/env node
/**
 * openagentifier — zero-dependency local server.
 *
 *   node openagentifier/server.js                 → wizard UI at http://127.0.0.1:62270
 *   node openagentifier/server.js verify <url>…   → conformance checks against deployed overlays
 *
 * Routes:
 *   GET  /                 → ui/index.html  (+ /app.js, /styles.css, /favicon.svg)
 *   GET  /lib/*            → openagentifier/lib (browser modules)
 *   GET  /shared/*         → openagentifier/shared (oaw-core.js, oaw-ui.js, oaw-ui.css)
 *   GET  /agent-manifest.json · /.well-known/… · /openagentifier.network.json · /links.json
 *                          → this app's OWN openagentic publication (CORS *, dynamic endpoint)
 *   GET  /oaw-overlay.js · /oaw-overlay.css → self-hosted drop-in overlay (the wizard's own panel)
 *   POST /api/fetch        → { url } → SiteProfile
 *   POST /api/draft        → { url } → { profile, classification, manifest, network }
 *   POST /api/generate     → { manifest, network, origin, basePath } → { checks, files, zipBase64, snippet }
 *   POST /api/verify       → { url } → { checks }
 *
 * This app is itself an open agentic site: see agent-manifest.json. Other sites can call
 * site.describe / analyze_site / generate_overlay (write → approval) / verify_site over RPC.
 */
import http from "node:http";
import { createReadStream, readFileSync, statSync, existsSync } from "node:fs";
import { extname, join, normalize, sep, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ingest } from "./lib/ingest.mjs";
import { classify, draftFromProfile, defaultBasePath } from "./lib/analyze.mjs";
import { generateBundle } from "./lib/generate.mjs";
import { verifyUrl } from "./lib/verify.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 62270);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".zip": "application/zip",
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

/* ------------------------------------------------------------- verify CLI */

const args = process.argv.slice(2);
if (args[0] === "verify") {
  const urls = args.slice(1);
  if (!urls.length) {
    console.error("Usage: node openagentifier/server.js verify <site-base-url> [<url>…]");
    process.exit(2);
  }
  let failed = 0;
  for (const url of urls) {
    console.log(`\n${url}`);
    const checks = await verifyUrl(url.endsWith("/") ? url : `${url}/`);
    for (const c of checks) {
      console.log(`  ${c.ok ? "✓" : "✗"} ${c.check}${c.detail ? ` (${c.detail})` : ""}`);
      if (!c.ok) failed++;
    }
  }
  console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
  process.exit(failed ? 1 : 0);
}

/* ------------------------------------------------------------- helpers */

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { ...CORS, "Content-Type": type });
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), "application/json; charset=utf-8");
}

async function readBody(req, limit = 3_000_000) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error("Body too large"), { code: "TOO_BIG" });
    chunks.push(c);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** Map a URL path to a file under one of the allowed roots, or null. Blocks traversal + dotfiles. */
function resolveFile(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  if (p === "/" || p === "/index.html") return join(HERE, "ui", "index.html");
  if (p === "/favicon.svg") return join(HERE, "ui", "favicon.svg");

  const roots = [
    { prefix: "/lib/", dir: join(HERE, "lib") },
    { prefix: "/templates/", dir: join(HERE, "templates") },
    { prefix: "/shared/", dir: join(HERE, "shared") },
    { prefix: "/", dir: join(HERE, "ui") },
  ];
  for (const { prefix, dir } of roots) {
    if (!p.startsWith(prefix)) continue;
    const rel = p.slice(prefix.length);
    if (!rel || rel.split("/").some((seg) => seg.startsWith(".") || seg === "")) return null;
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir + sep)) return null;
    try { if (statSync(file).isFile()) return file; } catch { /* next root */ }
  }
  return null;
}

/* --------------------------------------------------- self-publication */

const SELF_FILES = {
  "/openagentifier.network.json": () => join(HERE, "openagentifier.network.json"),
  "/links.json": () => join(HERE, "links.json"),
  "/directory-bridge.json": () => join(HERE, "directory-bridge.json"),
  "/oaw-overlay.js": () => join(HERE, "templates", "overlay.js"),
  "/oaw-overlay.css": () => join(HERE, "templates", "oaw-overlay.css"),
};

/**
 * Serve this app's own agent-manifest.json (endpoint rewritten to the URL the browser
 * actually used, or PUBLIC_URL when deployed) plus its network, links and overlay assets.
 * Returns the status code when handled, 0 when the path is not part of the publication.
 */
function serveSelfPublication(req, res, urlPath) {
  const path = urlPath.split("?")[0];
  const isManifest = path === "/agent-manifest.json" || path === "/.well-known/agent-manifest.json";
  if (isManifest) {
    try {
      const m = JSON.parse(readFileSync(join(HERE, "agent-manifest.json"), "utf8"));
      m.endpoint = (process.env.PUBLIC_URL || `http://${req.headers.host || `${HOST}:${PORT}`}/`).replace(/\/?$/, "/");
      const body = JSON.stringify(m, null, 2);
      res.writeHead(200, { ...CORS, "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
      if (req.method === "HEAD") res.end();
      else res.end(body);
      return 200;
    } catch (e) {
      sendJson(res, 500, { error: `manifest unreadable: ${e.message}` });
      return 500;
    }
  }
  const fileFn = SELF_FILES[path];
  if (fileFn) {
    const file = fileFn();
    if (!existsSync(file)) {
      send(res, 404, "Not found");
      return 404;
    }
    const type = MIME[extname(file)] || "application/octet-stream";
    const size = statSync(file).size;
    res.writeHead(200, { ...CORS, "Content-Type": type, "Content-Length": size });
    if (req.method === "HEAD") { res.end(); return 200; }
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
    return 200;
  }
  return 0;
}

/* --------------------------------------------------------------- server */

const server = http.createServer(async (req, res) => {
  const url = req.url || "/";
  const t0 = Date.now();
  const done = (status) => {
    if (!process.env.QUIET) console.log(`${req.method} ${url} ${status} ${Date.now() - t0}ms`);
  };

  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS);
      res.end();
      return done(204);
    }

    if (req.method === "POST" && url === "/api/fetch") {
      const body = await readBody(req);
      const profile = await ingest(String(body.url || ""));
      sendJson(res, 200, { profile });
      return done(200);
    }

    if (req.method === "POST" && url === "/api/draft") {
      const body = await readBody(req);
      const profile = await ingest(String(body.url || ""));
      const basePath = String(body.basePath || defaultBasePath(profile.finalUrl || profile.url));
      const path = basePath.endsWith("/") ? basePath : `${basePath}/`;
      const origin = new URL(profile.finalUrl || profile.url).origin;
      const endpoint = `${origin}${path}`;
      const draft = draftFromProfile(profile, { endpoint, basePath: path, trustedOrigins: [] });
      sendJson(res, 200, {
        profile,
        classification: draft.classification,
        manifest: draft.manifest,
        network: draft.network,
        endpoint,
        basePath: path,
      });
      return done(200);
    }

    if (req.method === "POST" && url === "/api/verify") {
      const body = await readBody(req);
      const target = String(body.url || "");
      if (!/^https?:\/\//.test(target)) return sendJson(res, 400, { error: "url must be an absolute http(s) URL" });
      const checks = await verifyUrl(target.endsWith("/") ? target : `${target}/`);
      sendJson(res, 200, { ok: checks.every((c) => c.ok), checks });
      return done(200);
    }

    /* This app's own openagentic publication (CORS * so other sites can discover it). */
    if (req.method === "GET" || req.method === "HEAD") {
      const selfPub = serveSelfPublication(req, res, url);
      if (selfPub) return done(selfPub);
    }

    if (req.method === "POST" && url === "/api/generate") {
      const body = await readBody(req);
      const { manifest, network, basePath = "/oaw/", origin } = body;
      if (!manifest || !network) return sendJson(res, 400, { error: "manifest and network are required" });
      const path = basePath.endsWith("/") ? basePath : `${basePath}/`;
      let baseOrigin = String(origin || "").replace(/\/+$/, "");
      if (!baseOrigin) return sendJson(res, 400, { error: "origin is required (the site's public origin)" });
      if (!/^https?:\/\//.test(baseOrigin)) baseOrigin = `https://${baseOrigin}`;
      const endpoint = `${baseOrigin}${path}`;
      const result = await generateBundle({ manifest, network, endpoint, basePath: path, persist: true });
      sendJson(res, 200, {
        ok: result.checks.every((c) => c.ok),
        endpoint,
        snippet: result.snippet,
        checks: result.checks,
        files: Object.fromEntries(Object.entries(result.files).map(([k, v]) => [k, Buffer.byteLength(v, "utf8")])),
        zipName: result.zipName,
        zipBase64: result.zip.toString("base64"),
        outDir: result.outDir,
      });
      return done(200);
    }

    if (req.method === "GET" || req.method === "HEAD") {
      const file = resolveFile(url);
      if (!file) {
        send(res, 404, "Not found");
        return done(404);
      }
      const type = MIME[extname(file)] || "application/octet-stream";
      const size = statSync(file).size;
      res.writeHead(200, { ...CORS, "Content-Type": type, "Content-Length": size });
      if (req.method === "HEAD") { res.end(); return done(200); }
      createReadStream(file).on("error", () => res.destroy()).pipe(res);
      return done(200);
    }

    send(res, 405, "Method not allowed");
    done(405);
  } catch (e) {
    const status = e.code === "TOO_BIG" ? 413 : 400;
    sendJson(res, status, { error: e.message || String(e), code: e.code || "ERROR" });
    done(status);
  }
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Stop that process or set PORT=<other>.`);
    process.exit(1);
  }
  console.error(e.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`openagentifier  http://${HOST}:${PORT}/`);
  console.log(`  wizard:   paste a URL, review the draft, download the overlay bundle`);
  console.log(`  self:     GET /agent-manifest.json  (this app is an open agentic site)`);
  console.log(`  verify:   node openagentifier/server.js verify <deployed-base-url>`);
});
