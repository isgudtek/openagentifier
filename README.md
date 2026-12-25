# openagentifier

**Turn any website into an open agentic site.**

A zero-dependency local web app that fetches a URL, classifies the site, drafts a conforming
`agent-manifest.json` + portable agent network, and ships a self-contained **drop-in overlay
bundle**: the OAW browser runtime, a floating agent panel, `.well-known` alias, `links.json`,
and a one-line install snippet.

It is itself an open agentic site — see [Openagentifier as an open agentic site](#openagentifier-as-an-open-agentic-site).

## Editions

| | **Static edition** | **Local edition** |
| --- | --- | --- |
| URL | https://isgudtek.github.io/openagentifier/ | http://127.0.0.1:62270 |
| Runs | fully in your browser (no account, no backend) | `node server.js` (Node 18+, zero deps) |
| Page fetch | direct, with a CORS-free reader fallback (`r.jina.ai`) | server-side, no CORS limits |
| Bundle | zipped client-side → download | written to `out/` + ZIP download |
| Extra | — | `/api/*` routes for other sites' RPC tools |

The static edition **is the app** at the repo's Pages root (packaged by `node package-app.mjs`).
A [transformed demo site](https://isgudtek.github.io/openagentifier/demo/) rides along at `./demo/`.

## Run locally

```bash
git clone https://github.com/isgudtek/openagentifier.git
cd openagentifier
node server.js        # → http://127.0.0.1:62270   (Node 18+, zero dependencies)
```

No install step. The static edition needs no run at all: open
https://isgudtek.github.io/openagentifier/ and use it. (Prefer a browser IDE? The repo
also ships a `.devcontainer` that auto-starts the server on port 62270.)

### Rebuild the Pages app after editing

```bash
node package-app.mjs   # refreshes docs/ (wizard at the root + lib/ + templates/ + shared/)
git add docs && git commit -m "refresh Pages app" && git push
```

Open http://127.0.0.1:62270 and follow **Analyze → Review → Generate**:

1. **Analyze** — paste a URL (or click an example). The server fetches the page, parses
   structure, JSON-LD, forms and search signals, classifies the site type and builds a
   deterministic draft. Optionally enable **LLM refinement** with a Mozilla Otari BYOK key
   (kept in this browser, sent only to `api.otari.ai`) to let a model rewrite the agents,
   tools and instructions from the live profile.
2. **Review** — edit the manifest and network as JSON with live checks against the real
   `validateManifest` from the shared runtime; adjust name, upload path and trusted peer
   origins.
3. **Generate** — one click builds the bundle: 38 conformance checks, file tree, install
   snippet, and a ZIP download. The bundle is also written to `out/<host>/`.

Install on the target site: upload the folder to the chosen path (default `/oaw/`), paste
one script tag before `</body>`:

```html
<script type="module" src="/oaw/oaw-overlay.js"></script>
```

Verify a deployment:

```bash
node server.js verify https://your.site/oaw/
```

## What the overlay gives a transformed site

- **Floating agent panel** — ask the site questions; the execution stream shows
  `page_analyst → site_concierge` handoffs, tool calls and telemetry.
- **Models** — Mozilla Otari BYOK, Gemini Nano on-device, Hybrid Auto, or deterministic
  Demo Mode (no key). Keys stay in the visitor's browser on that origin.
- **Cross-site RPC** — `window.OpenAgenticWeb` + `OAW_RPC_*` postMessage methods
  (`ping`, `manifest`, `getState`, `run`, `callTool`); unknown origins get a consent
  prompt, trusted origins are listed in the manifest.
- **Human-in-the-loop** — every write tool (`form.fill`, `form.submit`, or any
  `endpoint` tool declared as `write`) pauses on an **Approve Action?** card with the
  exact payload.
- **Tool handler kinds** (data-driven, edit them in the manifest):

  | kind | effect | what it does |
  | --- | --- | --- |
  | `site.describe` | read | identity, outline, tool catalog |
  | `page.extract` | read | CSS selector / JSON-LD extraction from the live DOM |
  | `page.search` | preview | URL-template search (`{{q}}`), parsed same-origin |
  | `page.navigate` | preview | same-origin navigation |
  | `form.fill` | write → approval | fill fields by selector |
  | `form.submit` | write → approval | submit a form (same-origin only) |
  | `endpoint` | read/preview/write | call a same-origin API route (`handler.path`) |

- **Directory bridge included** — every bundle ships `directory-bridge.json`, adds the `oaw_directory` binding to `links.json`, and appends one bridge line to the front agent instructions, so the site works with the [Open Agentic Web Directory](https://oawmoz.github.io/). Partner agents GET the directory index before querying peers and send one anonymous ping (`target_url`, `latency_ms`, `status`) after contacting a site. The site does not ping itself.
- **Bundle docs** — every ZIP ships two guides: `INSTALL.md` for the human installing the
  overlay (upload path, script tag, CORS, verify), and `SKILL.md` for a coding agent with
  repo/SSH access — a site-native **integration playbook** (inspect → propose a plan →
  implement against the real codebase → test → deploy only when authorized → report with
  rollback). The skill is instructions only; the browser overlay never executes it.

## Openagentifier as an open agentic site

The app publishes its own artifacts (CORS `*`, endpoint rewritten to the URL you opened it
from, or `PUBLIC_URL` when deployed):

| Resource | URL |
| --- | --- |
| Manifest | `GET /agent-manifest.json` |
| Spec alias | `GET /.well-known/agent-manifest.json` |
| Network | `GET /openagentifier.network.json` |
| Link map | `GET /links.json` |
| Runtime | `GET /oaw-overlay.js` + `/shared/*` |

…and the wizard loads that same overlay, so the app carries its own agent panel.

Queryable tools (callable from any agentic site over `callTool`, or from the panel):

| Tool | Effect | Route | What it does |
| --- | --- | --- | --- |
| `site.describe` | read | — | describe openagentifier itself |
| `analyze_site` | read | `POST /api/draft` | fetch + classify + draft an overlay for any URL |
| `generate_overlay` | **write → approval** | `POST /api/generate` | build the bundle from a manifest/network draft; returns checks + ZIP |
| `verify_site` | read | `POST /api/verify` | conformance checks against a deployed overlay |

Conformance: `node server.js verify http://127.0.0.1:62270/` — 25/25 checks.

Example: another site's agent can run
`callTool("analyze_site", { url: "https://example.com" })` to get a full draft back, then
`callTool("generate_overlay", { origin, manifest, network })` — which stops on an
**Approve Action?** card on this site before anything is built.

## API routes

```
POST /api/fetch    { url }                          → { profile }
POST /api/draft    { url, basePath? }               → { profile, classification, manifest, network, endpoint }
POST /api/generate { manifest, network, origin, basePath? } → { ok, checks, files, snippet, zipBase64, outDir }
POST /api/verify   { url }                          → { ok, checks }
```

## Files

```
  server.js                 zero-dep server: wizard UI, self-publication, API routes, verify CLI
  agent-manifest.json       this app's own openagentic manifest (queryable tools)
  openagentifier.network.json  its network: page_analyst + site_concierge
  links.json                peer-network link map
  lib/ingest.mjs            fetch + HTML profile parsing (no dependencies)
  lib/analyze.mjs           site-type classifier, deterministic drafts, LLM request/normalize
  lib/generate.mjs          bundle assembly, INSTALL.md, ZIP writer
  lib/verify.mjs            validateManifest-based checks (bundle + live HTTP)
  templates/overlay.js      the drop-in runtime bootstrap (also served as /oaw-overlay.js)
  templates/oaw-overlay.css panel chrome
  ui/                       the wizard source (index.html, app.js, styles.css)
  shared/                   vendored OAW runtime (oaw-core.js, oaw-ui.js, oaw-ui.css)
  package-app.mjs           copies ui/ lib/ templates/ shared/ → docs/ (Pages root app)
  docs/                     GitHub Pages source: the wizard at root + demo/ + self-manifest
  out/<host>/               generated bundles (gitignored)
```

## Standards conformance

Checked against the [Minimum Viable Specification for a Worldwide Agentic Web](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md):

| Requirement | Where |
| --- | --- |
| `agent-manifest.json` with networks (`name`, `front_man`, `hocon`) | `agent-manifest.json`, generated drafts |
| Top-site LLM router metadata (`llm_router`) | manifest + `draftFromProfile` |
| Resolved Neuro SAN network JSON (agents, instructions, schemas) | `*.network.json` |
| `links.json` peer-network link map | published + generated |
| `.well-known/agent-manifest.json` alias | server route + generated bundle |
| CORS `*` on public artifacts | all server responses; checked by `verify` |
| Parse & validate before any model call (fail closed) | overlay boot: `validateManifest`, `run`/`callTool`/RPC refuse on failure |
| Unavailable capabilities reported clearly | execution stream errors + `getState().unavailable_tools` |
| Consent before third-party contact | `createConsent` modal, origin-scoped session |
| User-owned writes (approval binds payload + origin) | `createApproval` on every `write` tool |
| BYOK credential handling | key in origin localStorage, sent only to the selected router |
| Bounded execution | tool loop ≤ 4 rounds, one schema-repair retry |

```bash
node server.js verify <base-url>   # 25 HTTP conformance checks
```

## Standards

- [Minimum Viable Specification for a Worldwide Agentic Web](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
  (profile `worldwide-agentic-web-mvp-0.2`, matching the vendored runtime in `shared/`)
- Neuro SAN agent-network data model (`metadata` + `tools[]` agents with instructions and
  JSON Schema outputs)
- Runtime shared verbatim with [Open Agentic Diorama Market](https://github.com/isgudtek/open-agentic-diorama-market):
  `oaw-core.js` (AgentRuntime, RPC, approvals, providers) and `oaw-ui.js` (stream,
  settings, approval/consent modals, Manifest Inspector)

## Env

| Var | Default | Purpose |
| --- | --- | --- |
| `PORT` | `62270` | wizard port |
| `HOST` | `127.0.0.1` | bind address |
| `PUBLIC_URL` | derived from Host header | endpoint written into the served manifest (set when deployed) |
| `QUIET` | — | set to disable request logging |
