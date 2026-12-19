/**
 * Site ingest: fetch a URL and reduce it to a SiteProfile the analyzer can draft from.
 * Node-only (server side, avoids browser CORS). Zero dependencies: regex HTML parsing.
 */
import { URL } from "node:url";

const UA = "openagentifier/1.0 (+openagentic site transformer)";
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 12_000;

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

async function fetchText(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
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
    }
    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    const charset = /charset=([\w-]+)/i.exec(res.headers.get("content-type") || "")?.[1] || "utf8";
    return {
      status: res.status,
      finalUrl: res.url,
      type: res.headers.get("content-type") || "",
      cors: res.headers.get("access-control-allow-origin"),
      text: buf.toString(charset.toLowerCase() === "iso-8859-1" ? "latin1" : "utf8"),
    };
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
    // content-before-name ordering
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

async function tryFetch(url) {
  try {
    const r = await fetchText(url);
    return r.status >= 200 && r.status < 400 ? r : null;
  } catch {
    return null;
  }
}

/** Fetch a URL and build the SiteProfile. */
export async function ingest(inputUrl) {
  let url;
  try {
    url = new URL(inputUrl.includes("://") ? inputUrl : `https://${inputUrl}`);
    if (!/^https?:$/.test(url.protocol)) throw new Error();
  } catch {
    throw Object.assign(new Error(`"${inputUrl}" is not an http(s) URL.`), { code: "BAD_URL" });
  }

  const page = await fetchText(url.href).catch((e) => {
    throw Object.assign(new Error(`Could not fetch ${url.href}: ${e.name === "AbortError" ? "timed out" : e.message}`), { code: "FETCH_FAILED" });
  });
  if (page.status >= 400) throw Object.assign(new Error(`${page.status} for ${page.href || url.href}`), { code: `HTTP_${page.status}` });
  if (!/html|xml|json|text/i.test(page.type) && page.text.length < 40) {
    throw Object.assign(new Error(`Unsupported content type: ${page.type || "unknown"}`), { code: "UNSUPPORTED" });
  }

  const base = page.finalUrl || url.href;
  const html = page.text;
  const title = textOf(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "") || url.hostname;
  const anchors = parseAnchors(html, base);
  const internal = anchors.filter((a) => sameHost(a.href, base));
  const external = anchors.filter((a) => !sameHost(a.href, base));
  const forms = parseForms(html);
  const jsonLd = parseJsonLd(html);
  const hs = headings(html);
  const search = detectSearch(html, anchors);

  // nav-ish links: anchors from <nav> or with short text near the top of the doc
  const navHtml = (html.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi) || []).join(" ");
  const navAnchors = navHtml ? parseAnchors(navHtml, base) : [];
  const nav = (navAnchors.length ? navAnchors : internal.slice(0, 12))
    .filter((a) => a.text && a.text.length <= 48)
    .slice(0, 12);

  // best-effort robots + sitemap (same origin only, tiny budget)
  const origin = new URL(base).origin;
  const robots = await tryFetch(`${origin}/robots.txt`);
  const sitemapUrls = [];
  if (robots) {
    const sm = [...robots.text.matchAll(/Sitemap:\s*(\S+)/gi)].map((m) => m[1]).slice(0, 2);
    for (const smUrl of sm.length ? sm : [`${origin}/sitemap.xml`]) {
      const doc = await tryFetch(smUrl);
      if (doc) {
        for (const loc of [...doc.text.matchAll(/<loc>\s*([\s\S]+?)\s*<\/loc>/gi)].map((m) => m[1].trim()).slice(0, 25)) {
          if (sameHost(loc, base)) sitemapUrls.push(loc);
        }
        if (sitemapUrls.length) break;
      }
    }
  } else {
    const doc = await tryFetch(`${origin}/sitemap.xml`);
    if (doc) {
      for (const loc of [...doc.text.matchAll(/<loc>\s*([\s\S]+?)\s*<\/loc>/gi)].map((m) => m[1].trim()).slice(0, 25)) {
        if (sameHost(loc, base)) sitemapUrls.push(loc);
      }
    }
  }

  const ldTypes = jsonLd.flatMap((j) => {
    const t = j["@type"];
    return Array.isArray(t) ? t : t ? [t] : [];
  }).filter(Boolean);

  return {
    url: url.href,
    finalUrl: base,
    origin: new URL(base).origin,
    status: page.status,
    fetchedAt: new Date().toISOString(),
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
    sitemap: sitemapUrls.slice(0, 20),
    hasRobots: !!robots,
    page: {
      bytes: Buffer.byteLength(html, "utf8"),
      anchorCount: anchors.length,
      scriptCount: (html.match(/<script\b/gi) || []).length,
      hasSearchInput: search.detected,
      formCount: forms.length,
    },
  };
}
