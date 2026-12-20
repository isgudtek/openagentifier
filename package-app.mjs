#!/usr/bin/env node
/**
 * Package the wizard as the GitHub Pages root: copy ui/, lib/, templates/ and shared/
 * into docs/ so https://isgudtek.github.io/openagentifier/ serves the full static app.
 *
 *   node package-app.mjs        (run in the standalone repo — it owns docs/)
 *
 * docs/index.html (the landing page) is replaced by the wizard; the self-publication
 * artifacts (agent-manifest.json, .well-known/, oaw-overlay.*, demo/) are untouched.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const docs = join(ROOT, "docs");

if (!existsSync(docs)) {
  console.error("docs/ not found — run this in the standalone repo (github.com/isgudtek/openagentifier), which owns the Pages source.");
  process.exit(1);
}

// ui/* → docs root (index.html, app.js, styles.css, favicon.svg, …)
for (const f of readdirSync(join(ROOT, "ui"))) {
  cpSync(join(ROOT, "ui", f), join(docs, f), { recursive: true });
}

// lib/, templates/, shared/ → docs/ (shared/ is also used by the self-overlay)
for (const d of ["lib", "templates", "shared"]) {
  rmSync(join(docs, d), { recursive: true, force: true });
  cpSync(join(ROOT, d), join(docs, d), { recursive: true });
}

mkdirSync(docs, { recursive: true });
console.log("docs/ app refreshed:");
console.log("  index.html · app.js · styles.css · favicon.svg  (site root = the wizard)");
console.log("  lib/  templates/  shared/");
console.log("  untouched: agent-manifest.json · .well-known/ · oaw-overlay.* · links.json · demo/");
