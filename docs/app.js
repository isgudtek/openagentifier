/**
 * openagentifier wizard: Analyze → Review → Generate.
 *
 * Two editions, detected at boot:
 *  - server mode (local `node server.js`): POST /api/draft + /api/generate — server-side
 *    fetch (no CORS limits), bundles written to out/.
 *  - static mode (github.io): everything runs in the browser — page fetch direct with a
 *    CORS-free reader fallback, bundle built and zipped client-side for download.
 *
 * LLM refinement always goes browser → Mozilla Otari (key stays in this browser).
 */
import { buildLlmRequest, normalizeLlmDraft, defaultBasePath, draftFromProfile } from "./lib/analyze.mjs";
import { ingestClient } from "./lib/ingest.mjs";
import { buildBundle } from "./lib/generate.mjs";
import { validateManifest, OTARI_MODELS, cleanApiKey, nanoAvailability, NanoProvider } from "./shared/oaw-core.js";

const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  apiMode: null,
  profile: null,
  classification: null,
  manifest: null,
  network: null,
  endpoint: null,
  basePath: "/oaw/",
  origin: null,
  generated: null,
  tab: "manifest",
};

const KEY_STORE = "openagentifier.otari";

/* ------------------------------------------------------------- helpers */

function showStep(n) {
  for (const i of [1, 2, 3]) {
    $(`#step${i}`).classList.toggle("on", i === n);
    $(`#step${i}`).hidden = i !== n;
  }
  for (const li of document.querySelectorAll("#steps li")) {
    const s = Number(li.dataset.step);
    li.classList.toggle("on", s === n);
    li.classList.toggle("done", s < n);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function logLine(text, cls = "") {
  const li = document.createElement("li");
  li.textContent = text;
  if (cls) li.className = cls;
  $("#log").append(li);
  $("#logCard").hidden = false;
  return li;
}

function showErr(el, msg) {
  const node = $(el);
  node.hidden = !msg;
  node.textContent = msg || "";
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

async function post(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`);
  return data;
}

/** Server mode = POST /api/draft answers 400 JSON for a bad URL; static hosts answer 404/405. */
async function detectApi() {
  try {
    const res = await fetch("/api/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "not-a-url" }),
    });
    if (res.status === 400) {
      const j = await res.json().catch(() => null);
      if (j && j.error) return true;
    }
  } catch { /* no server */ }
  return false;
}

/** Static mode: ingest in the browser (direct fetch, reader fallback), then the same draft. */
async function draftClient(url, basePathHint) {
  const profile = await ingestClient(url);
  const basePath = normalizeBase(basePathHint || defaultBasePath(profile.finalUrl || profile.url));
  const origin = new URL(profile.finalUrl || profile.url).origin;
  const endpoint = `${origin}${basePath}`;
  const d = draftFromProfile(profile, { endpoint, basePath, trustedOrigins: [] });
  return { profile, classification: d.classification, manifest: d.manifest, network: d.network, endpoint, basePath };
}

/** Static mode: build + zip the bundle in the browser from same-origin assets. */
async function generateClient() {
  const readAsset = (p) => fetch(new URL(`./${p}`, import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(`Could not load ${p} (${r.status}) — is the full app folder deployed?`);
    return r.text();
  });
  const endpoint = `${state.origin}${state.basePath}`;
  const r = await buildBundle({
    manifest: state.manifest,
    network: state.network,
    endpoint,
    basePath: state.basePath,
    readAsset,
  });
  const files = Object.fromEntries(
    Object.entries(r.files).map(([k, v]) => [k, new TextEncoder().encode(v).length]),
  );
  return {
    ok: r.checks.every((c) => c.ok),
    endpoint,
    snippet: r.snippet,
    checks: r.checks,
    files,
    zipName: r.zipName,
    zip: r.zip,
    outDir: null,
    builtIn: "browser",
  };
}

/* --------------------------------------------------------- form ↔ state */

function applyFormToManifest() {
  if (!state.manifest) return;
  state.manifest.name = $("#fName").value.trim() || state.manifest.name;
  state.manifest.description = $("#fDesc").value.trim() || state.manifest.description;
  state.basePath = normalizeBase($("#fBase").value);
  state.endpoint = `${state.origin}${state.basePath}`;
  state.manifest.endpoint = state.endpoint;
  if (state.manifest.catalog) state.manifest.catalog.base_path = state.basePath;
  const trust = $("#fTrust").value.split(",").map((s) => s.trim()).filter(Boolean);
  state.manifest.rpc = { ...(state.manifest.rpc || {}), trusted_origins: trust };
  $("#endpointPreview").textContent = state.endpoint;
}

function normalizeBase(v) {
  let p = String(v || "").trim() || "/oaw/";
  if (!p.startsWith("/")) p = `/${p}`;
  if (!p.endsWith("/")) p += "/";
  return p;
}

function applyManifestToForm() {
  $("#fName").value = state.manifest.name || "";
  $("#fDesc").value = state.manifest.description || "";
  $("#fBase").value = state.basePath;
  $("#fTrust").value = (state.manifest.rpc?.trusted_origins || []).join(", ");
  $("#endpointPreview").textContent = state.endpoint;
}

function loadEditor() {
  $("#editor").value = JSON.stringify(state.tab === "manifest" ? state.manifest : state.network, null, 2);
  validateEditor();
}

function readEditor() {
  try {
    const parsed = JSON.parse($("#editor").value);
    if (state.tab === "manifest") state.manifest = parsed;
    else state.network = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function validateEditor() {
  const status = $("#validStatus");
  let m, n;
  try { m = state.tab === "manifest" ? JSON.parse($("#editor").value) : state.manifest; }
  catch (e) { status.textContent = `✗ invalid JSON: ${e.message}`; status.className = "valid bad"; return false; }
  try { n = state.tab === "network" ? JSON.parse($("#editor").value) : state.network; }
  catch (e) { status.textContent = `✗ invalid JSON: ${e.message}`; status.className = "valid bad"; return false; }
  if (state.tab === "manifest") state.manifest = m; else state.network = n;
  const checks = validateManifest(m, n);
  const pass = checks.filter((c) => c.ok).length;
  const fails = checks.filter((c) => !c.ok);
  if (fails.length) {
    status.textContent = `✗ ${pass}/${checks.length} — ${fails[0].check}${fails[0].detail ? ` (${fails[0].detail})` : ""}`;
    status.className = "valid bad";
    return false;
  }
  status.textContent = `✓ ${pass}/${checks.length} conformance checks`;
  status.className = "valid ok";
  drawToolStrip(m);
  return true;
}

function drawToolStrip(m) {
  const strip = $("#toolStrip");
  strip.replaceChildren(...(m.tools || []).map((t) => {
    const span = document.createElement("span");
    span.className = `tool-pill ${t.effect}`;
    span.textContent = `${t.name} · ${t.effect}`;
    span.title = t.handler?.kind ? `handler: ${t.handler.kind}` : "";
    return span;
  }));
}

/* ------------------------------------------------------------ step 1 */

const EXAMPLES = [
  { url: "https://example.com", label: "our example" },
  { url: "https://archive95.net/view-einblicke/http://www.microsoft.com/", label: "Microsoft site 1995" },
  { url: "https://archive95.net/view-einblicke/http://www.yahoo.com/", label: "Yahoo 1995" },
];

for (const ex of EXAMPLES) {
  const b = document.createElement("button");
  b.className = "chip";
  b.type = "button";
  b.textContent = ex.label;
  b.title = ex.url;
  b.addEventListener("click", () => { $("#url").value = ex.url; analyze(); });
  $("#examples").append(b);
}

$("#url").addEventListener("keydown", (e) => { if (e.key === "Enter") analyze(); });
$("#analyzeBtn").addEventListener("click", analyze);
$("#logClear").addEventListener("click", () => { $("#log").replaceChildren(); showErr("#logErr", ""); });

async function analyze() {
  const url = $("#url").value.trim();
  if (!url) { showErr("#logErr", "Enter a URL first."); $("#logCard").hidden = false; return; }
  const btn = $("#analyzeBtn");
  btn.disabled = true;
  btn.classList.add("loading");
  $("#log").replaceChildren();
  showErr("#logErr", "");
  showErr("#step2Err", "");
  try {
    logLine(`GET ${url}${state.apiMode ? "" : " · static mode: direct fetch → reader fallback"}`);
    await sleep(180);
    const t0 = performance.now();
    const data = state.apiMode ? await post("/api/draft", { url }) : await draftClient(url);
    const ms = Math.round(performance.now() - t0);
    state.profile = data.profile;
    state.classification = data.classification;
    state.manifest = data.manifest;
    state.network = data.network;
    state.endpoint = data.endpoint;
    state.basePath = data.basePath;
    state.origin = new URL(data.profile.finalUrl || data.profile.url).origin;

    logLine(`fetched ${fmtBytes(data.profile.page.bytes)} · ${data.profile.links.internalCount} internal links · ${data.profile.headings.length} headings · ${ms}ms`, "ok");
    if (data.profile.via && data.profile.via !== "direct") {
      await sleep(120);
      logLine(`page read through ${data.profile.via} (browser CORS-free reader)`, "mut");
    }
    await sleep(140);
    logLine(`classified as ${data.classification.label} — ${data.classification.reasons[0] || "heuristics"}`, "ok");
    await sleep(140);
    const kinds = [...new Set((data.manifest.tools || []).map((t) => t.handler?.kind))].join(", ");
    logLine(`drafted ${data.manifest.tools.length} tools (${kinds}) · ${data.manifest.agents.length} agents · network "${data.network.metadata.name}"`, "ok");

    if (llm.use) {
      if (llm.provider === "otari" && !llm.key) {
        logLine("auto-refine needs an Otari key — add one, switch to Gemini Nano, or uncheck; using the deterministic draft", "mut");
      } else {
        await refineDraft();
      }
    } else {
      logLine("deterministic draft ready — enable LLM refinement for model-written agents", "mut");
    }
    logLine(`endpoint ${state.endpoint}`, "mut");
    enterReview();
  } catch (e) {
    showErr("#logErr", e.message);
    logLine(e.message, "bad");
  } finally {
    $("#analyzeBtn").disabled = false;
    $("#analyzeBtn").classList.remove("loading");
  }
}

/* ------------------------------------------------------ LLM refinement */

/* One LLM config shared by step 1 (auto-refine) and step 2 (✨ Enhance with AI). */
const llm = { use: false, provider: "otari", key: "", model: OTARI_MODELS[0] };

function loadLlm() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY_STORE) || "{}");
    if (typeof s.use === "boolean") llm.use = s.use;
    else if (s.useLlm != null) llm.use = !!s.useLlm; // legacy shape
    if (s.provider === "nano" || s.provider === "otari") llm.provider = s.provider;
    if (s.key) llm.key = s.key;
    if (s.model) llm.model = s.model;
  } catch { /* fresh start */ }
  if (!OTARI_MODELS.includes(llm.model)) llm.model = OTARI_MODELS[0];
}

function saveLlm() {
  localStorage.setItem(KEY_STORE, JSON.stringify(llm));
}

let nanoProbe = null;
async function probeNanoStatus() {
  const els = [$("#nanoStatus"), $("#fNanoStatus")].filter(Boolean);
  for (const el of els) { el.hidden = false; el.textContent = "checking on-device model…"; el.style.color = ""; }
  if (!nanoProbe) nanoProbe = nanoAvailability();
  const a = await nanoProbe;
  let text, color;
  if (a.status === "available") { text = "✓ available on this device"; color = "#34d399"; }
  else if (a.status === "downloadable") { text = "will download on first use"; color = "#fbbf24"; }
  else if (a.status === "downloading") { text = "downloading…"; color = "#fbbf24"; }
  else { text = `unavailable — ${a.reason || "needs desktop Chrome with built-in AI"}`; color = "#ff6b81"; }
  for (const el of els) { el.textContent = text; el.style.color = color; }
}

function syncLlm() {
  saveLlm();
  for (const el of document.querySelectorAll("[data-llm-use]")) el.checked = llm.use;
  for (const el of document.querySelectorAll("[data-llm-provider]")) el.value = llm.provider;
  for (const el of document.querySelectorAll("[data-llm-key]")) { if (el !== document.activeElement) el.value = llm.key; }
  for (const el of document.querySelectorAll("[data-llm-model]")) el.value = llm.model;
  const otari = llm.provider === "otari";
  for (const el of document.querySelectorAll('[data-llm="otari"]')) el.hidden = !otari;
  for (const el of document.querySelectorAll('[data-llm="nano"]')) el.hidden = otari;
  const ks = $("#keyStatus");
  if (ks) {
    ks.textContent = llm.provider === "nano"
      ? "Gemini Nano runs entirely on this device — no key, nothing leaves the browser."
      : llm.key
        ? "Key saved in this browser · sent only to api.otari.ai."
        : "No key yet — add one, or switch to Gemini Nano (local).";
  }
  if (llm.provider === "nano") probeNanoStatus();
}

function bindLlm() {
  const on = (sel, ev, fn) => {
    for (const el of document.querySelectorAll(sel)) {
      el.addEventListener(ev, () => { fn(el); syncLlm(); });
    }
  };
  on("[data-llm-use]", "change", (el) => { llm.use = el.checked; });
  on("[data-llm-provider]", "change", (el) => { llm.provider = el.value === "nano" ? "nano" : "otari"; nanoProbe = null; });
  on("[data-llm-key]", "input", (el) => { llm.key = el.value.trim(); });
  on("[data-llm-model]", "change", (el) => { llm.model = el.value; });
}

for (const sel of ["#otariModel", "#fOtariModel"]) {
  const box = $(sel);
  if (!box) continue;
  for (const m of OTARI_MODELS) {
    const o = document.createElement("option");
    o.value = m;
    o.textContent = m;
    box.append(o);
  }
}
loadLlm();
bindLlm();
syncLlm();

async function refineWithLlm() {
  const key = llm.key;
  if (!key) throw new Error("No Otari API key — add one, or switch the provider to Gemini Nano (local).");
  saveLlm();
  const model = llm.model;
  logLine(`refining with Mozilla Otari · ${model}…`, "mut");
  const req = buildLlmRequest(state.profile, { manifest: state.manifest, network: state.network, classification: state.classification }, { endpoint: state.endpoint, model });
  let res;
  try {
    res = await fetch(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cleanApiKey(key)}` },
      body: JSON.stringify({ ...req.body, model }),
    });
  } catch (e) {
    throw new Error(`Could not reach api.otari.ai: ${e.message}`);
  }
  const text = await res.text();
  if (!res.ok) {
    const hint = res.status === 421 ? " (key belongs to another Otari region — use the EU base URL)" : "";
    let detail = text.slice(0, 200);
    try { detail = JSON.parse(text).error?.message || JSON.parse(text).detail || detail; } catch { /* raw */ }
    throw new Error(`Otari ${res.status}: ${detail}${hint}`);
  }
  const j = JSON.parse(text);
  const content = j.choices?.[0]?.message?.content || "";
  let raw;
  try { raw = JSON.parse(content); }
  catch {
    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    if (start < 0 || end < 0) throw new Error("Otari did not return a JSON object.");
    raw = JSON.parse(content.slice(start, end + 1));
  }
  const refined = normalizeLlmDraft(raw, { manifest: state.manifest, network: state.network });
  state.manifest = refined.manifest;
  state.network = refined.network;
  const checks = validateManifest(state.manifest, state.network);
  logLine(`LLM draft normalized · ${checks.filter((c) => c.ok).length}/${checks.length} checks · ${j.usage?.total_tokens || "?"} tokens`, "ok");
}

async function refineWithNano() {
  logLine("refining with Gemini Nano (on-device)…", "mut");
  const req = buildLlmRequest(
    state.profile,
    { manifest: state.manifest, network: state.network, classification: state.classification },
    { endpoint: state.endpoint },
  );
  const system = req.body.messages[0].content;
  const prompt = JSON.stringify({
    profile: state.profile,
    draft: { manifest: state.manifest, network: state.network },
    endpoint: state.endpoint,
  });
  const nano = new NanoProvider({
    onEvent: (e) => { if (e.type === "note") logLine(e.text, "mut"); },
  });
  const r = await nano.generate({ agent: "refine", system, prompt, schema: null });
  const refined = normalizeLlmDraft(r.json, { manifest: state.manifest, network: state.network });
  state.manifest = refined.manifest;
  state.network = refined.network;
  const checks = validateManifest(state.manifest, state.network);
  logLine(
    `LLM draft normalized · ${checks.filter((c) => c.ok).length}/${checks.length} checks · ${r.telemetry.ms}ms · ${r.telemetry.tokens_in} tok (nano-local)`,
    "ok",
  );
}

async function refineDraft() {
  return llm.provider === "nano" ? refineWithNano() : refineWithLlm();
}

$("#enhanceBtn").addEventListener("click", async () => {
  $("#enhanceBtn").disabled = true;
  showErr("#step2Err", "");
  try {
    applyFormToManifest();
    await refineDraft();
    applyManifestToForm();
    loadEditor();
  } catch (e) {
    showErr("#step2Err", e.message);
  } finally {
    $("#enhanceBtn").disabled = false;
  }
});

/* ------------------------------------------------------------ step 2 */

function enterReview() {
  applyManifestToForm();
  renderProfile();
  state.tab = "manifest";
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === "manifest"));
  loadEditor();
  showStep(2);
}

function renderProfile() {
  const p = state.profile;
  const c = state.classification;
  $("#typeBadge").textContent = c.label;
  $("#profileTitle").textContent = p.title;
  $("#profileDesc").textContent = p.description || "No meta description.";
  const stats = [
    `${p.headings.length} headings`,
    `${p.links.internalCount} links`,
    `${p.forms.length} forms`,
    p.search.detected ? `search: ${p.search.field}` : "no search",
    p.ldTypes.length ? `JSON-LD: ${p.ldTypes.slice(0, 3).join(", ")}` : "no JSON-LD",
    p.lang ? `lang ${p.lang}` : "no lang",
    p.generator ? `via ${p.generator}` : null,
  ].filter(Boolean);
  $("#profileStats").replaceChildren(...stats.map((s) => {
    const li = document.createElement("li");
    li.textContent = s;
    return li;
  }));
  $("#profileReasons").replaceChildren(...(c.reasons.length ? c.reasons : ["heuristics: no strong signals"]).map((r) => {
    const li = document.createElement("li");
    li.textContent = r;
    return li;
  }));
}

for (const tab of document.querySelectorAll(".tab")) {
  tab.addEventListener("click", () => {
    readEditor(); // keep whatever was typed in the current tab
    state.tab = tab.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t === tab));
    loadEditor();
  });
}
$("#editor").addEventListener("input", validateEditor);

for (const id of ["#fName", "#fDesc", "#fBase", "#fTrust"]) {
  $(id).addEventListener("input", () => {
    applyFormToManifest();
    if (state.tab === "manifest") {
      // keep the editor in sync with the form for the visible manifest tab
      $("#editor").value = JSON.stringify(state.manifest, null, 2);
      validateEditor();
    }
  });
}

$("#backBtn").addEventListener("click", () => showStep(1));

$("#regenBtn").addEventListener("click", async () => {
  $("#regenBtn").disabled = true;
  try {
    const url = state.profile.finalUrl || state.profile.url;
    const data = state.apiMode
      ? await post("/api/draft", { url, basePath: state.basePath })
      : await draftClient(url, state.basePath);
    state.profile = data.profile;
    state.classification = data.classification;
    state.manifest = data.manifest;
    state.network = data.network;
    state.endpoint = data.endpoint;
    applyManifestToForm();
    renderProfile();
    loadEditor();
  } catch (e) {
    showErr("#step2Err", e.message);
  } finally {
    $("#regenBtn").disabled = false;
  }
});

$("#continueBtn").addEventListener("click", () => {
  showErr("#step2Err", "");
  applyFormToManifest();
  if (!readEditor()) { showErr("#step2Err", "Fix the JSON before continuing."); return; }
  if (!validateEditor()) { showErr("#step2Err", "Conformance checks must all pass before continuing."); return; }
  generate();
});

/* ------------------------------------------------------------ step 3 */

async function generate() {
  showStep(3);
  $("#checks").replaceChildren();
  $("#files").replaceChildren();
  showErr("#step3Err", "");
  const placeholder = document.createElement("li");
  placeholder.textContent = "Building bundle…";
  $("#checks").append(placeholder);
  try {
    const data = state.apiMode
      ? await post("/api/generate", {
          manifest: state.manifest,
          network: state.network,
          origin: state.origin,
          basePath: state.basePath,
        })
      : await generateClient();
    state.generated = data;
    renderGenerated(data);
  } catch (e) {
    $("#checks").replaceChildren();
    showErr("#step3Err", e.message);
  }
}

function renderGenerated(data) {
  const pass = data.checks.filter((c) => c.ok).length;
  const score = $("#score");
  score.textContent = `${pass}/${data.checks.length}`;
  score.className = `score ${pass === data.checks.length ? "ok" : "bad"}`;

  $("#checks").replaceChildren(...data.checks.map((c) => {
    const li = document.createElement("li");
    li.className = c.ok ? "ok" : "bad";
    const ic = document.createElement("span");
    ic.className = "ic";
    ic.textContent = c.ok ? "✓" : "✗";
    const label = document.createElement("span");
    label.textContent = c.check;
    li.append(ic, label);
    if (c.detail) {
      const d = document.createElement("span");
      d.className = "detail";
      d.textContent = ` ${c.detail}`;
      li.append(d);
    }
    return li;
  }));

  const entries = Object.entries(data.files);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  $("#bundleSize").textContent = `${entries.length} files · ${fmtBytes(total)}`;
  $("#files").replaceChildren(...entries.map(([name, size]) => {
    const li = document.createElement("li");
    const n = document.createElement("span");
    n.textContent = name;
    const s = document.createElement("span");
    s.className = "sz";
    s.textContent = fmtBytes(size);
    li.append(n, s);
    return li;
  }));

  $("#snippet").textContent = data.snippet;
  $("#installPath").textContent = state.basePath;
  $("#installNote").textContent = data.builtIn === "browser"
    ? `endpoint ${data.endpoint} · built in your browser — download the ZIP · verify with: node server.js verify ${data.endpoint}`
    : `endpoint ${data.endpoint} · bundle also written to ${data.outDir || "(memory only)"} · verify with: node server.js verify ${data.endpoint}`;

  const btn = $("#downloadBtn");
  btn.onclick = () => downloadZip(data);
  btn.disabled = false;
  btn.textContent = `⬇ Download ${data.zipName}`;
}

function downloadZip(data) {
  const bytes = data.zip instanceof Uint8Array
    ? data.zip
    : Uint8Array.from(atob(data.zipBase64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: "application/zip" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = data.zipName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

$("#back2Btn").addEventListener("click", () => showStep(2));
$("#restartBtn").addEventListener("click", () => {
  state.profile = state.classification = state.manifest = state.network = state.generated = null;
  $("#log").replaceChildren();
  $("#logCard").hidden = true;
  $("#url").value = "";
  showStep(1);
});

/* ---------------------------------------------------------------- boot */

const copyText = async (text, btn) => {
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = "Copied ✓";
    setTimeout(() => { btn.textContent = old; }, 1500);
  } catch {
    btn.textContent = "Select + ⌘C";
  }
};
$("#copyBtn").addEventListener("click", () => copyText($("#snippet").textContent, $("#copyBtn")));
const copyLocal = $("#copyLocalBtn");
if (copyLocal) copyLocal.addEventListener("click", () => copyText($("#localCmds").textContent, copyLocal));

showStep(1);
$("#url").focus();
state.apiMode = await detectApi();
$("#analyzeHint").textContent = state.apiMode
  ? "Local server detected — pages are fetched server-side (no CORS limits) and bundles are written to out/."
  : "Static edition — pages are fetched from your browser (direct, with a CORS-free reader fallback); the bundle is zipped client-side.";
