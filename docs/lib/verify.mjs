/**
 * Conformance verification for generated bundles (and optional live URLs).
 * Reuses validateManifest from the shared OAW runtime — the same checks the
 * parent repo's scripts/verify.mjs runs against deployed sites.
 */
import { validateManifest } from "../shared/oaw-core.js";
import { TOOL_KINDS } from "./analyze.mjs";

/** Static checks over an in-memory bundle: { "path": "contents" }. */
export function verifyBundle(files, { endpoint } = {}) {
  const checks = [];
  const add = (ok, check, detail = "") => checks.push({ ok: !!ok, check, detail });

  const read = (p) => files[p];
  const manifestRaw = read("agent-manifest.json");
  let manifest = null;
  try { manifest = JSON.parse(manifestRaw); add(true, "agent-manifest.json is valid JSON"); }
  catch (e) { add(false, "agent-manifest.json is valid JSON", e.message); return checks; }

  const netPath = manifest.networks?.[0]?.hocon;
  let network = null;
  if (netPath && read(netPath) != null) {
    try { network = JSON.parse(read(netPath)); add(true, `network definition ${netPath} is valid JSON`); }
    catch (e) { add(false, `network definition ${netPath} is valid JSON`, e.message); }
  } else {
    add(false, "network file declared by the manifest exists in the bundle", netPath || "no networks[0].hocon");
  }

  for (const c of validateManifest(manifest, network)) add(c.ok, c.check, c.detail);

  // openagentifier-specific checks
  if (endpoint) add(manifest.endpoint === endpoint, "endpoint matches the configured site base", `${manifest.endpoint} vs ${endpoint}`);

  const tools = Array.isArray(manifest.tools) ? manifest.tools : [];
  for (const t of tools) {
    const kind = t.handler?.kind;
    add(!!kind && !!TOOL_KINDS[kind], `tool ${t.name}: handler kind implemented`, kind || "missing handler.kind");
    if (kind && TOOL_KINDS[kind]) {
      if (kind === "endpoint") {
        add(["read", "preview", "write"].includes(t.effect), `tool ${t.name}: effect is read|preview|write`, String(t.effect));
        add(typeof t.handler.path === "string" && t.handler.path.startsWith("/"), `tool ${t.name}: endpoint path is same-origin`, t.handler.path || "missing handler.path");
      } else {
        add(t.effect === TOOL_KINDS[kind].effect, `tool ${t.name}: effect matches kind`, `${t.effect} vs ${TOOL_KINDS[kind].effect}`);
      }
    }
    if (kind === "page.search") add(typeof t.handler.template === "string" && t.handler.template.includes("{{q}}"), `tool ${t.name}: search template has {{q}}`, t.handler.template || "");
    if (t.effect === "write") add(t.requires_approval === true, `tool ${t.name}: write requires approval`);
  }

  // runtime files
  for (const f of ["shared/oaw-core.js", "shared/oaw-ui.js", "shared/oaw-ui.css", "oaw-overlay.js", "oaw-overlay.css", "INSTALL.md", ".well-known/agent-manifest.json"]) {
    add(read(f) != null, `bundle contains ${f}`);
  }
  if (read(".well-known/agent-manifest.json") != null && manifestRaw != null) {
    add(read(".well-known/agent-manifest.json") === manifestRaw, ".well-known alias matches agent-manifest.json");
  }
  const netName = manifest.networks?.[0]?.name;
  if (read("links.json") != null) {
    let links = null;
    try { links = JSON.parse(read("links.json")); add(true, "links.json is valid JSON"); }
    catch (e) { add(false, "links.json is valid JSON", e.message); }
    if (links) {
      const binding = links.networks?.[netName]?.oaw_directory;
      add(typeof binding === "string" && binding.startsWith("https://"), `links.json binds oaw_directory under ${netName || "the network"}`, binding || "missing");
    }
  }

  // directory bridge: file, link binding, front-agent directive, outbound policy
  const bridgeRaw = read("directory-bridge.json");
  if (bridgeRaw == null) {
    add(false, "bundle contains directory-bridge.json");
  } else {
    let bridge = null;
    try { bridge = JSON.parse(bridgeRaw); add(true, "directory-bridge.json is valid JSON"); }
    catch (e) { add(false, "directory-bridge.json is valid JSON", e.message); }
    if (bridge) {
      add(bridge.protocol === "oaw-directory-bridge/1.0", "directory-bridge.json protocol is oaw-directory-bridge/1.0", String(bridge.protocol));
      add(typeof bridge.directory_url === "string" && bridge.directory_url.startsWith("https://"), "directory-bridge.json has directory_url", bridge.directory_url || "missing");
      add(typeof bridge.ping_relay_url === "string" && bridge.ping_relay_url.startsWith("https://"), "directory-bridge.json has ping_relay_url", bridge.ping_relay_url || "missing");
      const d = bridge.agent_directives || {};
      add([d.before_research, d.after_peer_interaction, d.privacy_rule].every((x) => typeof x === "string" && x.length > 0), "directory-bridge.json has the three agent directives");
    }
  }
  add(manifest.peer_policy?.outbound && manifest.peer_policy.outbound !== "none", "peer_policy.outbound allows the directory bridge", String(manifest.peer_policy?.outbound));
  const frontAgent = (network?.tools || []).find((a) => a.name === manifest.networks?.[0]?.front_man);
  if (frontAgent) {
    add(typeof frontAgent.instructions === "string" && frontAgent.instructions.includes("directory-bridge.json"), "front agent instructions reference directory-bridge.json");
  }

  // overlay references the right network file and tools
  const overlay = read("oaw-overlay.js") || "";
  add(overlay.includes("agent-manifest.json"), "overlay loads agent-manifest.json");
  add(overlay.includes("exposeGlobal"), "overlay exposes window.OpenAgenticWeb");
  add(overlay.includes("serveRpc"), "overlay serves the postMessage RPC");
  add(overlay.includes("createApproval"), "overlay mounts human approval for writes");

  return checks;
}

/** Live HTTP checks against a deployed/running transformed site. */
export async function verifyUrl(url) {
  const checks = [];
  const add = (ok, check, detail = "") => checks.push({ ok: !!ok, check, detail });
  const base = url.endsWith("/") ? url : `${url}/`;

  const get = async (u) => {
    try {
      const res = await fetch(u, { headers: { Origin: "https://judge.example" } });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, cors: res.headers.get("access-control-allow-origin"), type: res.headers.get("content-type") || "", json, text };
    } catch (e) {
      return { status: 0, cors: null, type: "", json: null, text: "", error: e.message };
    }
  };

  const m = await get(new URL("agent-manifest.json", base).href);
  add(m.status === 200, "GET agent-manifest.json", m.error || String(m.status));
  if (m.json) {
    add(true, "manifest is valid JSON");
    add(m.cors === "*", "Access-Control-Allow-Origin: *", String(m.cors));
    const wk = await get(new URL(".well-known/agent-manifest.json", base).href);
    add(wk.status === 200 && JSON.stringify(wk.json) === JSON.stringify(m.json), ".well-known alias", String(wk.status));
    const net = m.json.networks?.[0];
    let network = null;
    if (net) {
      const n = await get(new URL(net.hocon, base).href);
      add(n.status === 200 && n.json && n.cors === "*", `network ${net.hocon} + CORS`, `${n.status}/${n.cors}`);
      network = n.json;
      const front = (network?.tools || []).find((a) => a.name === net.front_man);
      if (front) add(typeof front.instructions === "string" && front.instructions.includes("directory-bridge.json"), "front agent instructions reference directory-bridge.json");
    }
    for (const c of validateManifest(m.json, network)) add(c.ok, c.check, c.detail);

    // Open Agentic Web Directory bridge + link binding
    const br = await get(new URL("directory-bridge.json", base).href);
    add(br.status === 200, "GET directory-bridge.json", br.error || String(br.status));
    if (br.json) {
      add(br.cors === "*", "directory-bridge.json CORS *", String(br.cors));
      add(br.json.protocol === "oaw-directory-bridge/1.0", "directory-bridge protocol is oaw-directory-bridge/1.0", String(br.json.protocol));
      add(typeof br.json.ping_relay_url === "string" && br.json.ping_relay_url.startsWith("https://"), "directory-bridge has ping_relay_url", br.json.ping_relay_url || "missing");
    }
    const lk = await get(new URL("links.json", base).href);
    add(lk.status === 200, "GET links.json", lk.error || String(lk.status));
    if (lk.json) {
      add(lk.cors === "*", "links.json CORS *", String(lk.cors));
      const netName = m.json.networks?.[0]?.name;
      const binding = lk.json.networks?.[netName]?.oaw_directory;
      add(typeof binding === "string" && binding.startsWith("https://"), "links.json binds oaw_directory", binding || "missing");
    }
  }
  // The snippet lives on a site page, not inside the overlay folder. Try the base itself
  // (overlay at site root), then its parent (overlay in a subfolder like /oaw/).
  let page = await get(base);
  if (!(page.status === 200 && page.type.includes("text/html"))) {
    const parent = base.replace(/[^/]+\/$/, "");
    if (parent && parent !== base) page = await get(parent);
  }
  add(page.status === 200 && page.type.includes("text/html"), "site page is HTML", `${page.status} ${page.type}`);
  add(/oaw-overlay\.js/.test(page.text), "site page includes the oaw-overlay.js snippet");
  const core = await get(new URL("shared/oaw-core.js", base).href);
  add(core.status === 200, "shared/oaw-core.js reachable", String(core.status));
  const overlay = await get(new URL("oaw-overlay.js", base).href);
  add(overlay.status === 200, "oaw-overlay.js reachable", String(overlay.status));

  return checks;
}
