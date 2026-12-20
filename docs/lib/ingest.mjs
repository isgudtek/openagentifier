/**
 * Site ingest: fetch a URL (or reader proxy) and reduce it to a SiteProfile.
 * Browser + Node safe: pure web APIs only (fetch, TextDecoder, global URL) — no Buffer,
 * no node: modules. Zero dependencies: regex HTML parsing.
 *
 *   normalizeUrl(input)         → URL | throws BAD_URL
 *   fetchPage(url)              → { status, finalUrl, type, cors, text }   (direct fetch)
 *   fetchViaReader(url)         → { status, finalUrl, type, text, via }    (r.jina.ai, CORS-safe)
 *   parsePage({url, ...page})   → SiteProfile                               (pure)
 *   ingest(url)                 → SiteProfile + robots/sitemap              (Node: direct fetch)
 */

const UA = "openagentifier/1.0 (+openagentic site transformer)";
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 12_000;
const READER = "https://r.jina.ai/";

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : null;
};
const unesc = (s) => String(s ?? "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
const textOf = (html) => unesc(String(html).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const abs = (href, base) => { try { return new URL(href, base).href; } catch { return null; } };
const sameHost = (a, b) => { try { return new URL(a).host === new URL(b).host; } catch { return false; } };

/** Validate and normalize a user-supplied URL. Throws { code: "BAD_URL" }. */
export function normalizeUrl(inputUrl) {
  try {
    const url = new URL(String(inputUrl).includes("://") ? String(inputUrl) : `https://${inputUrl}`);
    if (!/^https?:$/.test(url.protocol)) throw new Error();
    return url;
  } catch {
    throw Object.assign(new Error(`"${inputUrl}" is not an http(s) URL.`), { code: "BAD_URL" });
  }
}

function decodeBody(bytes, contentType) {
  const label = (/charset=([\w-]+)/i.exec(contentType || "")?.[1] || "utf-8").replace("_", "-");
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function concatChunks(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

/** Direct fetch of a page (Node: full headers; browser: forbidden headers are ignored by fetch). */
export async function fetchPage(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/json,text/plain,*/*" },
    });
    const reader = res.body?.getReader();
    const chunks = [];
    let size = 0, done = false;
    if (reader) {
      while (!done) {
        const { value, done: d } = await reader.read();
        done = d;
        if (value) {
          size += value.length;
          chunks.push(value);
          if (size > MAX_BYTES) { ctrl.abort(); break; }
        }
      }
    } else {
      chunks.push(new Uint8Array(await res.arrayBuffer()));
    }
    const type = res.headers.get("content-type") || "";
    return {
      status: res.status,
      finalUrl: res.url || String(url),
      type,
      cors: res.headers.get("access-control-allow-origin"),
      text: decodeBody(concatChunks(chunks), type),
      via: "direct",
    };
  } finally {
    clearTimeout(t);
  }
}

/**
 * CORS-safe read via the r.jina.ai HTML reader (verified: reflects Origin, allows the
 * x-respond-with preflight). Used by the browser when the target site blocks direct fetch.
 */
export async function fetchViaReader(targetUrl) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = await fetch(READER + targetUrl, {
      signal: ctrl.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "x-respond-with": "html", Accept: "text/html" },
    });
    if (!res.ok) {
      throw Object.assign(new Error(`reader returned ${res.status} for ${targetUrl}`), { code: "READER_HTTP" });
    }
    return {
      status: 200,
      finalUrl: targetUrl,
      type: "text/html",
      cors: res.headers.get("access-control-allow-origin"),
      text: await res.text(),
      via: "r.jina.ai",
    };
  } catch (e) {
    if (e.code) throw e;
    throw Object.assign(
      new Error(`Could not fetch ${targetUrl} directly or via the reader: ${e.name === "AbortError" ? "timed out" : e.message}`),
      { code: "FETCH_FAILED" },
    );
  } finally {
    clearTimeout(t);
  }
}

function parseForms(html) {
  const forms = [];
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m;
  while ((m = re.exec(html)) && forms.length < 8) {
    const opening = `<form${m[1]}>`;
    const inner = m[2];
    const fields = [];
    const ire = /<(input|textarea|select)\b([^>]*)>/gi;
    let f;
    while ((f = ire.exec(inner)) && fields.length < 12) {
      const tag = f[1].toLowerCase();
      fields.push({
        tag,
        name: attr(f[2], "name") || "",
        type: attr(f[2], "type") || (tag === "textarea" ? "textarea" : tag === "select" ? "select" : "text"),
        placeholder: unesc(attr(f[2], "placeholder") || ""),
        required: /\brequired\b/i.test(f[2]),
      });
    }
    forms.push({
      action: attr(opening, "action") || "",
      method: (attr(opening, "method") || "get").toLowerCase(),
      fields,
    });
  }
  return forms;
}

function parseJsonLd(html) {
  const out = [];
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 10) {
    try {
      const v = JSON.parse(m[1].trim());
      for (const item of Array.isArray(v) ? v : v["@graph"] || [v]) {
        if (item && typeof item === "object") out.push(item);
      }
    } catch { /* skip malformed */ }
  }
  return out;
}

function parseAnchors(html, base) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 400) {
    const href = abs(attr(m[1], "href") || "", base);
    if (!href || /^(javascript:|mailto:|tel:|data:)/i.test(href)) continue;
    const text = textOf(m[2]).slice(0, 80);
    out.push({ text, href });
  }
  return out;
}

function headings(html) {
  const out = [];
  const re = /<h([12])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 20) {
    const t = textOf(m[2]).slice(0, 120);
    if (t) out.push({ level: Number(m[1]), text: t });
  }
  return out;
}

function meta(html, ...keys) {
  for (const key of keys) {
    const re = new RegExp(`<meta\\b[^>]*(?:name|property|itemprop)\\s*=\\s*["']${key}["'][^>]*>`, "i");
    const tag = html.match(re)?.[0];
    if (tag) {
      const c = attr(tag, "content");
      if (c) return unesc(c);
    }
    const re2 = new RegExp(`<meta\\b[^>]*content\\s*=\\s*("([^"]*)"|'([^']*)')[^>]*(?:name|property)\\s*=\\s*["']${key}["']`, "i");
    const t2 = html.match(re2)?.[0];
    if (t2) {
      const c = attr(t2, "content");
      if (c) return unesc(c);
    }
  }
  return null;
}

/** Best-effort search endpoint guess: search input name, or a /search link pattern. */
function detectSearch(html, anchors) {
  const input = html.match(/<input\b[^>]*(?:type\s*=\s*["']search["']|name\s*=\s*["'](q|query|search|s|keyword)["'])[^>]*>/i);
  if (input) {
    const name = attr(input[0], "name") || "q";
    return { detected: true, field: name, hint: "search input on page" };
  }
  const link = anchors.find((a) => /\/(search|find|find-in-docs)(\/|\?|$)/i.test(a.href) || /[?&](q|query|search)=/i.test(a.href));
  if (link) return { detected: true, field: "q", hint: `pattern: ${link.href}` };
  return { detected: false, field: null, hint: null };
}

/**
 * Pure: reduce a fetched page to a SiteProfile. No I/O.
 * @param {{url: string, finalUrl?: string, status?: number, type?: string, text: string, via?: string, sitemap?: string[], hasRobots?: boolean}} page
 */
export function parsePage(page) {
  const inputUrl = normalizeUrl(page.url);
  const status = page.status ?? 200;
  const type = page.type || "text/html";
  if (status >= 400) {
    throw Object.assign(new Error(`${status} for ${page.finalUrl || inputUrl.href}`), { code: `HTTP_${status}` });
  }
  if (!/html|xml|json|text/i.test(type) && page.text.length < 40) {
    throw Object.assign(new Error(`Unsupported content type: ${type || "unknown"}`), { code: "UNSUPPORTED" });
  }

  const base = page.finalUrl || inputUrl.href;
  const html = page.text;
  const title = textOf(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "") || inputUrl.hostname;
  const anchors = parseAnchors(html, base);
  const internal = anchors.filter((a) => sameHost(a.href, base));
  const external = anchors.filter((a) => !sameHost(a.href, base));
  const forms = parseForms(html);
  const jsonLd = parseJsonLd(html);
  const hs = headings(html);
  const search = detectSearch(html, anchors);

  const navHtml = (html.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi) || []).join(" ");
  const navAnchors = navHtml ? parseAnchors(navHtml, base) : [];
  const nav = (navAnchors.length ? navAnchors : internal.slice(0, 12))
    .filter((a) => a.text && a.text.length <= 48)
    .slice(0, 12);

  const ldTypes = jsonLd.flatMap((j) => {
    const t = j["@type"];
    return Array.isArray(t) ? t : t ? [t] : [];
  }).filter(Boolean);

  return {
    url: inputUrl.href,
    finalUrl: base,
    origin: new URL(base).origin,
    status,
    fetchedAt: new Date().toISOString(),
    via: page.via || "direct",
    title,
    description: meta(html, "description", "og:description", "twitter:description"),
    ogImage: meta(html, "og:image", "twitter:image"),
    themeColor: meta(html, "theme-color"),
    lang: html.match(/<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i)?.[1] || null,
    generator: meta(html, "generator"),
    canonical: abs(meta(html, "canonical") || "", base) || base,
    headings: hs,
    nav,
    links: {
      internal: internal.slice(0, 40).map(({ text, href }) => ({ text, href })),
      external: external.slice(0, 15).map(({ text, href }) => ({ text, href })),
      internalCount: internal.length,
      externalCount: external.length,
    },
    forms: forms.map((f) => ({
      ...f,
      action: f.action ? abs(f.action, base) || f.action : base,
    })),
    search,
    jsonLd: jsonLd.slice(0, 6).map((j) => ({ "@type": j["@type"] || null, name: j.name || null, description: (j.description || "").slice(0, 200) || null })),
    ldTypes: [...new Set(ldTypes)].slice(0, 10),
    sitemap: (page.sitemap || []).slice(0, 20),
    hasRobots: page.hasRobots ?? false,
    page: {
      bytes: new TextEncoder().encode(html).length,
      anchorCount: anchors.length,
      scriptCount: (html.match(/<script\b/gi) || []).length,
      hasSearchInput: search.detected,
      formCount: forms.length,
    },
  };
}

/**
 * Browser-side ingest: direct fetch first (works for CORS-friendly sites), then the reader.
 * Returns a SiteProfile. No robots/sitemap (cross-origin in the browser).
 */
export async function ingestClient(inputUrl) {
  const url = normalizeUrl(inputUrl);
  let fetched;
  try {
    fetched = await fetchPage(url.href);
    if (fetched.status >= 400) {
      // A CORS-blocked target often surfaces as a network error instead; a real HTTP
      // error status came through, so it is a genuine response — report it.
      return parsePage({ ...fetched, url: url.href });
    }
  } catch {
    fetched = await fetchViaReader(url.href);
  }
  return parsePage({ ...fetched, url: url.href });
}

async function tryFetch(url) {
  try {
    const r = await fetchPage(url);
    return r.status >= 200 && r.status < 400 ? r : null;
  } catch {
    return null;
  }
}

/** Node ingest: direct fetch + robots/sitemap enrichment (server-side, no CORS limits). */
export async function ingest(inputUrl) {
  const url = normalizeUrl(inputUrl);
  const page = await fetchPage(url.href).catch((e) => {
    throw Object.assign(new Error(`Could not fetch ${url.href}: ${e.name === "AbortError" ? "timed out" : e.message}`), { code: "FETCH_FAILED" });
  });

  // best-effort robots + sitemap (same origin only, tiny budget)
  const origin = new URL(page.finalUrl || url.href).origin;
  const robots = await tryFetch(`${origin}/robots.txt`);
  const sitemapUrls = [];
  if (robots) {
    const sm = [...robots.text.matchAll(/Sitemap:\s*(\S+)/gi)].map((m) => m[1]).slice(0, 2);
    for (const smUrl of sm.length ? sm : [`${origin}/sitemap.xml`]) {
      const doc = await tryFetch(smUrl);
      if (doc) {
        for (const loc of [...doc.text.matchAll(/<loc>\s*([\s\S]+?)\s*<\/loc>/gi)].map((m) => m[1].trim()).slice(0, 25)) {
          if (sameHost(loc, url.href)) sitemapUrls.push(loc);
        }
        if (sitemapUrls.length) break;
      }
    }
  } else {
    const doc = await tryFetch(`${origin}/sitemap.xml`);
    if (doc) {
      for (const loc of [...doc.text.matchAll(/<loc>\s*([\s\S]+?)\s*<\/loc>/gi)].map((m) => m[1].trim()).slice(0, 25)) {
        if (sameHost(loc, url.href)) sitemapUrls.push(loc);
      }
    }
  }

  return parsePage({
    ...page,
    url: url.href,
    sitemap: sitemapUrls,
    hasRobots: !!robots,
  });
}
