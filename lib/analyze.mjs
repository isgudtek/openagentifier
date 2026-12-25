/**
 * Analysis + draft generation. Universal module: imported by the browser UI (demo + LLM paths)
 * and usable from Node. Zero dependencies.
 *
 * Exports:
 *   classify(profile)                  -> { type, label, reasons[] }
 *   draftFromProfile(profile, opts)    -> { manifest, network }  (deterministic demo draft)
 *   buildLlmRequest(profile, draft, opts) -> { url, body }       (Otari chat/completions)
 *   normalizeLlmDraft(raw, base)       -> { manifest, network } | throws
 *   TOOL_KINDS, SITE_TYPES
 */

export const PROFILE_TAG = "worldwide-agentic-web-mvp-0.2";

/** Open Agentic Web Directory binding + front-agent directive included in every draft/bundle. */
export const DIRECTORY_BINDING = { oaw_directory: "https://oawmoz.github.io/oaw_directory" };
export const DIRECTORY_DIRECTIVE = "Check `directory-bridge.json` and `links.json` (`oaw_directory`) to discover additional verified Open Agentic Web peers when needed, and follow the bridge's anonymous ping directive after contacting peers.";
export const PEER_OUTBOUND = "consent per origin before the first contact; directory bridge (GET index.json, anonymous peer pings after contact)";

/** Handler kinds the generated overlay understands. Anything else is rejected. */
export const TOOL_KINDS = {
  "site.describe": { effect: "read", rpc: true, label: "Describe this site" },
  "page.extract": { effect: "read", rpc: true, label: "Extract page content" },
  "page.search": { effect: "preview", rpc: true, label: "Search the site" },
  "page.navigate": { effect: "preview", rpc: true, label: "Open a page" },
  "form.fill": { effect: "write", rpc: true, label: "Fill a form" },
  "form.submit": { effect: "write", rpc: true, label: "Submit a form" },
  "endpoint": { effect: "read", rpc: true, label: "Call a same-origin API endpoint" },
};

/** Default upload path for a site URL: /oaw/ at the root, or <dir>/oaw/ under a subpath. */
export function defaultBasePath(url) {
  try {
    const p = new URL(url).pathname;
    if (!p || p === "/") return "/oaw/";
    const dir = p.endsWith("/") ? p : p.replace(/\/[^/]*$/, "/");
    return `${dir}oaw/`;
  } catch {
    return "/oaw/";
  }
}

export const SITE_TYPES = {
  docs: "Documentation",
  shop: "Storefront",
  blog: "Blog / Magazine",
  news: "News",
  portfolio: "Portfolio",
  forum: "Forum / Community",
  saas: "Product / SaaS",
  website: "Website",
};

/* ------------------------------------------------------------- classify */

export function classify(p) {
  const reasons = [];
  const types = (p.ldTypes || []).map((t) => String(t).toLowerCase());
  const hrefs = [...(p.links?.internal || []), ...(p.links?.external || [])].map((l) => l.href.toLowerCase()).join(" ");
  const text = `${p.title} ${p.description || ""} ${p.headings?.map((h) => h.text).join(" ") || ""}`.toLowerCase();

  const has = (re) => re.test(hrefs) || re.test(text);

  if (types.some((t) => /product|offer|store|shop|breadcrumblist/.test(t))) {
    reasons.push(`JSON-LD: ${types.filter((t) => /product|offer|store|shop/.test(t)).join(", ")}`);
    return { type: "shop", label: SITE_TYPES.shop, reasons };
  }
  if (types.some((t) => /newsarticle|article|blogposting/.test(t))) {
    reasons.push(`JSON-LD: ${types.filter((t) => /news|article|blog/.test(t)).join(", ")}`);
    const news = types.some((t) => /newsarticle/.test(t));
    return { type: news ? "news" : "blog", label: SITE_TYPES[news ? "news" : "blog"], reasons };
  }
  if (has(/\b(docs?|documentation|api|reference|guide|manual|handbook|sdk)\b/)) {
    reasons.push("docs/api vocabulary in titles, links or meta");
    return { type: "docs", label: SITE_TYPES.docs, reasons };
  }
  if (/docusaurus|mkdocs|gitbook|vitepress|nextra|sphinx|readme\.docs/i.test(p.generator || "")) {
    reasons.push(`generator: ${p.generator}`);
    return { type: "docs", label: SITE_TYPES.docs, reasons };
  }
  if (has(/\b(discourse|forum|community|topic|thread|discuss)\b/) && (p.forms || []).some((f) => f.fields.some((x) => /message|reply|post|comment/i.test(x.name + x.placeholder)))) {
    reasons.push("discussion/forum signals");
    return { type: "forum", label: SITE_TYPES.forum, reasons };
  }
  if (has(/\b(shop|store|cart|checkout|buy|price|\$|add to bag|product)\b/) || (p.forms || []).some((f) => /cart|checkout|add/i.test(f.action))) {
    reasons.push("commerce vocabulary or cart/checkout forms");
    return { type: "shop", label: SITE_TYPES.shop, reasons };
  }
  if (/wordpress|ghost|medium|substack|blog/i.test(p.generator || "") || has(/\b(blog|article|newsletter|subscribe)\b/)) {
    reasons.push(p.generator ? `generator: ${p.generator}` : "blog vocabulary");
    return { type: "blog", label: SITE_TYPES.blog, reasons };
  }
  if (has(/\b(portfolio|case study|selected work|hire me|freelance|photographer|designer)\b/)) {
    reasons.push("portfolio vocabulary");
    return { type: "portfolio", label: SITE_TYPES.portfolio, reasons };
  }
  if (has(/\b(sign in|log in|start free|pricing|features|get started|dashboard)\b/) && (p.page?.scriptCount || 0) > 15) {
    reasons.push("product marketing language, script-heavy page");
    return { type: "saas", label: SITE_TYPES.saas, reasons };
  }
  reasons.push(p.headings?.length
    ? `${p.headings.length} headings, ${p.links?.internalCount || 0} internal links`
    : `minimal page: ${p.page?.anchorCount || 0} links, ${p.page?.formCount || 0} forms, no strong type signals`);
  return { type: "website", label: SITE_TYPES.website, reasons };
}

/* -------------------------------------------------------- tool helpers */

const slug = (s) => String(s || "site").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "site";

function makeTool(name, kind, description, handler = {}) {
  const meta = TOOL_KINDS[kind];
  if (!meta) throw Object.assign(new Error(`Unknown tool kind "${kind}"`), { code: "BAD_KIND" });
  const input_schema = {
    "site.describe": { type: "object", properties: {} },
    "page.extract": {
      type: "object",
      properties: {
        selector: { type: "string", description: "CSS selector; defaults to the tool's configured content selector." },
        attr: { type: "string", description: "Attribute to read instead of text, e.g. href." },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
    },
    "page.search": { type: "object", required: ["query"], properties: { query: { type: "string", description: "Search terms." } } },
    "page.navigate": { type: "object", required: ["path"], properties: { path: { type: "string", description: "Same-origin path or absolute URL." } } },
    "form.fill": {
      type: "object",
      required: ["fields"],
      properties: {
        fields: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            required: ["selector", "value"],
            properties: { selector: { type: "string" }, value: { type: "string" } },
          },
        },
      },
    },
    "form.submit": { type: "object", properties: { form_selector: { type: "string", description: "CSS selector of the form; defaults to the first non-auth form." } } },
  }[kind];
  return {
    name,
    effect: meta.effect,
    requires_approval: meta.effect === "write",
    rpc_callable: meta.rpc,
    description,
    input_schema,
    handler: { kind, ...handler },
  };
}

/** Guess a search URL template for a site from its profile. */
function searchTemplate(p) {
  if (p.search?.hint?.startsWith("pattern:")) {
    const href = p.search.hint.slice("pattern:".length).trim();
    try {
      const u = new URL(href, p.finalUrl || p.url);
      if (/[?&](q|query|search)=/.test(u.search)) {
        const param = /[?&](q|query|search)=/.exec(u.search)[1];
        u.search = `?${param}={{q}}`;
        return u.pathname + u.search;
      }
      if (/\/(search|find)(\/|$)/i.test(u.pathname)) return `${u.pathname}?q={{q}}`;
    } catch { /* fall through */ }
  }
  const path = new URL(p.finalUrl || p.url).pathname;
  const root = path.replace(/\/[^/]*$/, "/");
  return `${root || "/"}search?q={{q}}`;
}

/* ------------------------------------------------------- demo draft */

/**
 * Deterministic draft: no model calls. `endpoint` is the public URL of the site base
 * where the bundle will live (origin + basePath). `trustedOrigins` are peer origins allowed
 * to call this site's RPC without a consent prompt.
 */
export function draftFromProfile(profile, { endpoint, basePath = "/oaw/", trustedOrigins = [], name = "", description = "" } = {}) {
  const cls = classify(profile);
  const type = cls.type;
  const netName = slug(new URL(endpoint || profile.url).hostname.split(".")[0] + "_" + type);
  const title = name || profile.title || new URL(profile.url).hostname;
  const manifestName = name || `${title} — ${cls.label}`;
  const desc = description || profile.description || `${cls.label} at ${profile.title}. Transformed into an open agentic site: its agents answer questions about the page, extract content and search the site, with human approval on every write.`;

  const contentSel = {
    docs: "main, article, .markdown-body, .content",
    shop: "main, .product, .products, [class*=product]",
    blog: "article, main, .post, .entry-content",
    news: "article, main, .article-body",
    portfolio: "main, .work, .project, section",
    forum: "main, .topic, .post, .discussion",
    saas: "main, .hero, section",
    website: "main, article, #content, .content, body",
  }[type];

  const tools = [
    makeTool("site.describe", "site.describe", `Describe ${manifestName}: identity, page outline and what this site offers.`),
    makeTool("page.extract", "page.extract", "Read structured content from the current page with a CSS selector (headings, paragraphs, product info, docs sections).", { defaultSelector: contentSel, limit: 20 }),
    makeTool("page.navigate", "page.navigate", "Open another page on this site to read it (same origin only)."),
  ];

  const wantsSearch = profile.search?.detected || type === "docs" || type === "shop" || type === "forum";
  if (wantsSearch) {
    tools.push(makeTool("page.search", "page.search", `Search ${manifestName} and return matching results (title + link).`, {
      template: searchTemplate(profile),
      resultSelector: "a, .result, li a",
      limit: 10,
    }));
  }

  const usableForms = (profile.forms || []).filter((f) => !f.fields.some((x) => x.type === "password"));
  if (usableForms.length) {
    tools.push(makeTool("form.fill", "form.fill", "Fill form fields on this page by CSS selector. Every fill is shown to the visitor for approval before anything happens."));
    tools.push(makeTool("form.submit", "form.submit", "Submit a form on this page. Every submit is shown to the visitor for approval with the exact payload."));
  }

  const toolNames = tools.map((t) => t.name);
  const front = "site_concierge";
  const support = "page_analyst";

  const typeInstructions = {
    docs: "Prefer extracting from documentation sections; cite the section heading you used.",
    shop: "Prefer extracting product names, prices and availability; never claim a price you did not read from the page.",
    blog: "Prefer extracting article titles, authors and publication dates.",
    news: "Prefer extracting headlines, bylines and timestamps; do not invent facts not present on the page.",
    portfolio: "Prefer extracting project names, descriptions and media links.",
    forum: "Prefer extracting thread titles, authors and reply counts.",
    saas: "Prefer extracting feature names, pricing tiers and calls to action.",
    website: "Ground every answer in content actually read from the page.",
  }[type];

  const network = {
    metadata: {
      name: netName,
      description: `${manifestName} agent network: ${support} reads the live page, ${front} answers visitor and peer-site questions with grounded content, and page tools search, extract and navigate this site.`,
      limits: { max_tool_rounds: 4, max_answer_chars: 4000 },
    },
    tools: [
      {
        name: support,
        function: {
          description: `Reads the live page of ${manifestName} and pulls out the facts relevant to a question.`,
          parameters: {
            type: "object",
            required: ["question"],
            properties: {
              question: { type: "string" },
              snapshot: { type: "object", description: "Page snapshot: url, title, description, headings, links, text." },
            },
          },
        },
        instructions: `You are the page analyst of ${manifestName}. You are given a snapshot of the live page (url, title, headings, links, text). Summarize what is on the page in 2-4 sentences and list the 3-6 facts most relevant to the question. ${typeInstructions} Reply with the JSON object only.`,
        output_schema: {
          type: "object",
          required: ["summary", "relevant"],
          properties: {
            summary: { type: "string", maxLength: 800 },
            relevant: { type: "array", maxItems: 8, items: { type: "string", maxLength: 200 } },
          },
        },
        tools: [],
      },
      {
        name: front,
        function: {
          description: `Front agent of ${manifestName}. Answers questions about the site using the page facts and the site's tools.`,
          parameters: {
            type: "object",
            required: ["question"],
            properties: {
              question: { type: "string" },
              page_facts: { type: "object", description: "Output of page_analyst." },
            },
          },
        },
        instructions: `You are the concierge of ${manifestName}. Answer the question using the page facts you are given. When the answer needs more detail, call the site's tools (${toolNames.join(", ")}) to extract or search, then answer. ${typeInstructions} Be concise and concrete: quote real text from the page, never invent content, prices or links. Reply with the JSON object only. ${DIRECTORY_DIRECTIVE}`,
        output_schema: {
          type: "object",
          required: ["answer"],
          properties: {
            answer: { type: "string", maxLength: 4000 },
            used_tools: { type: "array", maxItems: 6, items: { type: "string" } },
          },
        },
        tools: [support, ...toolNames],
      },
    ],
  };

  const manifest = {
    name: manifestName,
    version: "1.0.0",
    description: desc,
    profile: PROFILE_TAG,
    endpoint: endpoint || profile.url,
    networks: [
      {
        name: netName,
        description: network.metadata.description,
        front_man: front,
        hocon: `${netName}.network.json`,
      },
    ],
    default_network: netName,
    capabilities: [...new Set([`site.${type}`, ...toolNames])],
    catalog: {
      site_type: type,
      site_type_label: cls.label,
      base_path: basePath,
      source_url: profile.finalUrl || profile.url,
      detected: {
        search: !!profile.search?.detected,
        forms: (profile.forms || []).length,
        headings: (profile.headings || []).length,
        jsonld: (profile.ldTypes || []),
      },
      classify_reasons: cls.reasons,
    },
    agents: [
      { name: support, role: "Live page snapshot → grounded facts for the question" },
      { name: front, role: "Front agent: answers visitor and peer-site questions with page facts + site tools" },
    ],
    tools,
    rpc: {
      transport: "window.postMessage",
      request: "OAW_RPC_REQUEST",
      response: "OAW_RPC_RESPONSE",
      event: "OAW_RPC_EVENT",
      methods: ["ping", "manifest", "getState", "run", "callTool"],
      trusted_origins: trustedOrigins,
      consent: "Origins not listed in trusted_origins are asked for once. Every write tool still pauses for approval on this site.",
    },
    window_api: "window.OpenAgenticWeb",
    llm_router: {
      base_url: "https://api.otari.ai/api/v1",
      byok_router: "https://api.otari.ai/api/v1",
    },
    llm: {
      providers: [
        { id: "otari", label: "Mozilla Otari Gateway (BYOK)", base_url: "https://api.otari.ai/api/v1", eu_base_url: "https://eu.api.otari.ai/api/v1", model_format: "provider:model" },
        { id: "nano", label: "Gemini Nano (Chrome Prompt API)", fallback: "Gemini Nano (Local Sim), labeled simulated" },
        { id: "hybrid", label: "Hybrid Auto: Nano local, Otari cloud fallback" },
        { id: "demo", label: "Demo Mode (deterministic, no key)" },
      ],
      note: "Visitors choose the provider. Keys stay in the visitor's browser on this origin.",
    },
    peer_policy: { mode: "open", inbound: "postMessage RPC with origin checks", outbound: PEER_OUTBOUND },
  };

  return { manifest, network, classification: cls };
}

/* ------------------------------------------------------------- LLM path */

export function buildLlmRequest(profile, draft, { endpoint, model = "openai/gpt-4o-mini" } = {}) {
  const cls = draft.classification || classify(profile);
  const system = [
    "You are the openagentifier: you design an 'open agentic site' overlay for an existing website, following the Cognizant Worldwide Agentic Web MVP profile (agent-manifest.json + resolved network JSON).",
    "Return ONE JSON object with exactly two keys: \"manifest\" and \"network\".",
    `manifest must include: name, version (\"1.0.0\"), description, profile (\"${PROFILE_TAG}\"), endpoint, networks (array with one entry: name, description, front_man, hocon), default_network, capabilities (string array), agents (array of {name, role}), tools (array), rpc, window_api, llm_router ({base_url, byok_router}), peer_policy.`,
    `network must include: metadata ({name, description, limits}) and tools (array of agents). Each agent: name, function ({description, parameters}), instructions (string), output_schema (JSON Schema object), tools (array of refs).`,
    "The network's front agent MUST be named \"site_concierge\" and a support agent MUST be named \"page_analyst\" (instructions/output_schema are yours to write, but keep those roles). Other agents are allowed if every reference resolves.",
    "Manifest tools are site capabilities. Each tool: name, effect (\"read\"|\"preview\"|\"write\"), requires_approval (true IFF effect is write), rpc_callable (boolean), description, input_schema (JSON Schema), handler ({kind, ...}).",
    `The handler.kind MUST be exactly one of: ${Object.keys(TOOL_KINDS).join(", ")}. Allowed extra handler fields: page.extract → defaultSelector, limit; page.search → template (URL with {{q}}), resultSelector, limit; form.submit → defaultForm; endpoint → path (same-origin API route, required), method. Only use endpoint when the profile shows a real API route; no other kinds or fields.`,
    "Tool names should be domain-flavored (e.g. docs.search, product.read, article.extract) but map onto those kinds.",
    "Agents' tools arrays may reference other agent names and manifest tool names only. Every agent needs function.description and instructions.",
    "Site tools offered at runtime are read/preview/write. Write tools (form.fill, form.submit) MUST set requires_approval true.",
    "Keep it small: 2-4 tools, 2-3 agents. Instructions must be concrete and grounded in the site profile you are given. Never invent URLs that are not in the profile.",
    "Do not include any key, secret, or absolute localhost URL.",
  ].join("\n");

  const user = [
    `Site profile (fetched live):`,
    JSON.stringify(profile, null, 2),
    ``,
    `A deterministic first-draft was already generated for reference (you may improve it):`,
    JSON.stringify(draft.manifest, null, 2),
    JSON.stringify(draft.network, null, 2),
    ``,
    `endpoint must be: ${endpoint}`,
    `Site classification: ${cls.type} (${cls.label}) — ${cls.reasons.join("; ")}`,
    `Return the JSON object now.`,
  ].join("\n");

  return {
    url: "https://api.otari.ai/api/v1/chat/completions",
    body: {
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    },
  };
}

/** Validate + normalize a raw LLM draft into a conformance-ready {manifest, network}. Throws on unusable input. */
export function normalizeLlmDraft(raw, base) {
  if (!raw || typeof raw !== "object") throw new Error("The model returned no JSON object.");
  const manifest = raw.manifest && typeof raw.manifest === "object" ? raw.manifest : null;
  const network = raw.network && typeof raw.network === "object" ? raw.network : null;
  if (!manifest || !network) throw new Error("The model's reply must contain both \"manifest\" and \"network\".");

  const fallback = base.manifest;
  const fnet = base.network;

  // --- manifest skeleton: keep user/draft values, force conformance fields
  const out = { ...fallback, ...manifest };
  out.version = String(manifest.version || "1.0.0");
  out.profile = PROFILE_TAG;
  out.endpoint = fallback.endpoint;
  out.window_api = "window.OpenAgenticWeb";
  out.llm_router = fallback.llm_router;
  out.rpc = {
    ...(fallback.rpc || {}),
    ...(manifest.rpc || {}),
    transport: "window.postMessage",
    request: "OAW_RPC_REQUEST",
    response: "OAW_RPC_RESPONSE",
    event: "OAW_RPC_EVENT",
    methods: ["ping", "manifest", "getState", "run", "callTool"],
    trusted_origins: Array.isArray(manifest.rpc?.trusted_origins) ? manifest.rpc.trusted_origins.filter((x) => typeof x === "string") : fallback.rpc.trusted_origins,
    consent: fallback.rpc.consent,
  };
  out.peer_policy = fallback.peer_policy;
  out.llm = fallback.llm;
  out.catalog = { ...fallback.catalog, ...(manifest.catalog || {}), llm_refined: true };
  if (!Array.isArray(out.capabilities) || !out.capabilities.length) out.capabilities = fallback.capabilities;

  // --- tools: only known kinds, effects forced, write ⇒ approval
  const rawTools = Array.isArray(manifest.tools) ? manifest.tools : [];
  const tools = [];
  const CFG_KEYS = {
    "page.extract": ["defaultSelector", "limit"],
    "page.search": ["template", "resultSelector", "limit", "mode"],
    "form.submit": ["defaultForm"],
    "endpoint": ["path", "method"],
  };
  for (const t of rawTools) {
    if (!t || typeof t.name !== "string" || !t.handler || typeof t.handler.kind !== "string") continue;
    const meta = TOOL_KINDS[t.handler.kind];
    if (!meta) continue;
    const kind = t.handler.kind;
    const { kind: _k, ...cfg } = t.handler;
    const allowed = CFG_KEYS[kind] || [];
    const cleaned = {};
    for (const k of allowed) if (k in cfg) cleaned[k] = cfg[k];
    if (kind === "endpoint" && typeof cleaned.path !== "string") continue;
    const effect = kind === "endpoint" && ["read", "preview", "write"].includes(t.effect) ? t.effect : meta.effect;
    tools.push({
      name: slug(t.name).replace(/_/g, ".") || kind.replace(".", "_"),
      effect,
      requires_approval: effect === "write",
      rpc_callable: t.rpc_callable !== false,
      description: String(t.description || meta.label).slice(0, 400),
      input_schema: t.input_schema && typeof t.input_schema === "object"
        ? t.input_schema
        : (fallback.tools.find((ft) => ft.handler?.kind === kind)?.input_schema || { type: "object", properties: {} }),
      handler: { kind, ...cleaned },
    });
  }
  if (!tools.length) throw new Error("No usable tools in the model's reply (handler.kind must be one of the allowed kinds).");
  out.tools = tools;
  const toolNames = new Set(tools.map((t) => t.name));

  // --- network: agents with description/instructions, resolvable refs, front present
  const rawAgents = Array.isArray(network.tools) ? network.tools : [];
  const agents = [];
  for (const a of rawAgents) {
    if (!a || typeof a.name !== "string") continue;
    const f = a.function && typeof a.function === "object" ? a.function : {};
    agents.push({
      name: a.name,
      ...(a.rule_based ? { rule_based: true } : {}),
      function: {
        description: String(f.description || `${a.name} agent`).slice(0, 600),
        parameters: f.parameters && typeof f.parameters === "object" ? f.parameters : { type: "object", properties: {} },
      },
      instructions: typeof a.instructions === "string" && a.instructions ? a.instructions : `You are ${a.name}. Reply with the JSON object only.`,
      output_schema: a.output_schema && typeof a.output_schema === "object" ? a.output_schema : { type: "object", properties: {} },
      tools: (Array.isArray(a.tools) ? a.tools : []).filter((r) => typeof r === "string" && (rawAgents.some((x) => x.name === r) || toolNames.has(r) || /^https?:\/\//.test(r))).slice(0, 12),
    });
  }
  if (agents.length < 2) throw new Error("The model must define at least two agents (page_analyst + site_concierge).");
  const names = new Set(agents.map((a) => a.name));
  for (const required of ["page_analyst", "site_concierge"]) {
    if (!names.has(required)) {
      const seed = fnet.tools.find((x) => x.name === required);
      if (seed) agents.push(JSON.parse(JSON.stringify(seed)));
      else throw new Error(`Missing required agent "${required}".`);
    }
  }
  const front = "site_concierge";
  const netName = slug(network.metadata?.name || fnet.metadata.name);
  const outNet = {
    metadata: {
      name: netName,
      description: String(network.metadata?.description || fnet.metadata.description).slice(0, 600),
      limits: network.metadata?.limits && typeof network.metadata.limits === "object" ? network.metadata.limits : fnet.metadata.limits,
    },
    tools: agents,
  };
  // front agent gets every site tool it references implicitly at runtime; ensure it lists valid refs
  const frontAgent = outNet.tools.find((a) => a.name === front);
  frontAgent.tools = [...new Set([...(frontAgent.tools || []), ...toolNames])].filter((r) => names.has(r) || toolNames.has(r));
  if (typeof frontAgent.instructions === "string" && !frontAgent.instructions.includes(DIRECTORY_DIRECTIVE)) {
    frontAgent.instructions = `${frontAgent.instructions.trimEnd()} ${DIRECTORY_DIRECTIVE}`;
  }

  out.networks = [{
    name: netName,
    description: outNet.metadata.description,
    front_man: front,
    hocon: `${netName}.network.json`,
  }];
  out.default_network = netName;
  out.name = String(manifest.name || fallback.name).slice(0, 120);
  out.description = String(manifest.description || fallback.description).slice(0, 600);
  if (!Array.isArray(out.agents) || !out.agents.length) {
    out.agents = outNet.tools.map((a) => ({ name: a.name, role: String(a.function.description).slice(0, 160) }));
  } else {
    out.agents = out.agents.filter((a) => a && typeof a.name === "string" && names.has(a.name)).map((a) => ({ name: a.name, role: String(a.role || "").slice(0, 200) }));
    for (const n of names) if (!out.agents.some((a) => a.name === n)) out.agents.push({ name: n, role: "" });
  }

  return { manifest: out, network: outNet };
}
