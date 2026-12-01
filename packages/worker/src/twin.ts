// SPDX-License-Identifier: MIT
import type { Classification } from "./classify";
import { twinPath } from "./classify";
import type { Config, Env } from "./env";
import { fetchOriginHtml, fetchOriginPath, isHtml, rewriteLocation } from "./origin";
import { cacheKey, getCached, putCached } from "./cache";
import { extract } from "./transform/extract";
import { approxTokens, toMarkdown } from "./transform/markdown";
import { prerenderEnabled, renderHtml } from "./prerender";
import { usageTake } from "./pitch";
import { buildFrontmatter, renderFrontmatter } from "./transform/frontmatter";
import { parity, PARITY_MIN } from "./transform/parity";

export const SPA_MIN_TEXT = 200;
const MAX_HTML_BYTES = 5 * 1024 * 1024;

export type Served = "twin" | "html" | "passthrough";

export interface TwinOutcome {
  response: Response;
  served: Served;
  tokens?: number;
  bytes?: number;
  /** size of the origin HTML the twin was built from */
  sourceBytes?: number;
  reason?: "cache-hit" | "built" | "prerendered" | "redirect" | "non-200" | "non-html" | "too-large" | "spa-skip" | "rendered" | "has-text" | "parity";
}

export interface BuiltTwin {
  markdown: string;
  tokens: number;
  title?: string;
  description?: string;
}

/** Fetch + convert one page. Returns null when the page should not get a twin. */
export async function buildTwinFromResponse(res: Response, pageUrl: URL, env: Env): Promise<{ twin: BuiltTwin; sourceBytes: number } | { skip: "spa-skip" | "parity"; html: string }> {
  return buildTwinFromHtml(await res.text(), pageUrl, env, res.headers.get("last-modified"));
}

export async function buildTwinFromHtml(html: string, pageUrl: URL, env: Env, lastModified: string | null = null, css = ""): Promise<{ twin: BuiltTwin; sourceBytes: number } | { skip: "spa-skip" | "parity"; html: string }> {
  const sourceBytes = new TextEncoder().encode(html).length;
  const ex = await extract(html, pageUrl, css);
  if (ex.textLength < SPA_MIN_TEXT) return { skip: "spa-skip", html };
  const body = await toMarkdown(ex.html, env.AI);
  const fm = buildFrontmatter(ex.meta, pageUrl.toString(), lastModified);
  const markdown = `${renderFrontmatter(fm)}\n\n${body}\n`;
  // never serve a twin with words the page doesn't have (converter bug, odd markup): the HTML instead
  if (parity(html, markdown) < PARITY_MIN) return { skip: "parity", html };
  return { twin: { markdown, tokens: approxTokens(markdown), title: fm.title, description: fm.description }, sourceBytes };
}

export function twinHeaders(cfg: Config, tokens: number, pageUrl?: URL): Headers {
  const h = new Headers({
    "content-type": "text/markdown; charset=utf-8",
    vary: "accept, user-agent",
    "x-markdown-tokens": String(tokens),
    "content-signal": `ai-train=${cfg.contentSignalTrain}, search=yes, ai-input=yes`,
    "cache-control": `public, max-age=${cfg.cacheTtl}`,
    "x-twinpage": "twin",
  });
  // The HTML page stays the original: tells any crawler the twin is an alternate view, not a second page.
  if (pageUrl) h.set("link", `<${pageUrl.toString()}>; rel="canonical"`);
  return h;
}

/**
 * Serve the AI twin for `cls.sourcePath`. Returns null when the caller should
 * fall back to a plain passthrough of the ORIGINAL request (e.g. a real .md
 * file on the origin).
 */
export async function serveTwin(request: Request, cls: Classification, cfg: Config, env: Env, ctx: ExecutionContext, opts: { bypassCache?: boolean } = {}): Promise<TwinOutcome | null> {
  const publicUrl = new URL(request.url);
  // hosted: a twin is only ever built and cached for this tenant's own host (shared cache)
  const site = (env.SITE ?? "").toLowerCase();
  if (site && publicUrl.hostname !== site && publicUrl.hostname !== `www.${site}` && `www.${publicUrl.hostname}` !== site) return null;
  const pageUrl = new URL(publicUrl.toString());
  pageUrl.pathname = cls.sourcePath;
  pageUrl.search = ""; // one twin per page, matching the cache key
  const key = cacheKey(publicUrl, cls.sourcePath);

  const hit = opts.bypassCache ? undefined : await getCached(key);
  if (hit) {
    const out = new Response(hit.body, hit);
    out.headers.set("x-twinpage-cache", "hit");
    return { response: out, served: "twin", tokens: Number(hit.headers.get("x-markdown-tokens")) || undefined, reason: "cache-hit" };
  }

  const res = await fetchOriginHtml(publicUrl, cls.sourcePath, cfg);

  if (res.status >= 300 && res.status < 400) {
    return { response: rewriteLocation(res, publicUrl, cfg, cls.mdPath ? twinPath : undefined), served: "passthrough", reason: "redirect" };
  }
  if (res.status !== 200 || !isHtml(res)) {
    if (cls.mdPath) return null;
    return { response: res, served: "passthrough", reason: res.status !== 200 ? "non-200" : "non-html" };
  }
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_HTML_BYTES) return { response: res, served: "passthrough", reason: "too-large" };

  const html = await res.clone().text();
  const css = await pageCss(html, publicUrl, cfg);
  let result = await buildTwinFromHtml(html, pageUrl, env, res.headers.get("last-modified"), css);
  let prerendered = false;
  if ("skip" in result && result.skip === "spa-skip" && prerenderEnabled(env) && (await renderAllowed(env))) {
    // JavaScript-only page: render it in a browser and try again
    const rendered = await renderHtml(env, publicUrl.origin + cls.sourcePath + publicUrl.search);
    if (rendered) {
      const again = await buildTwinFromHtml(rendered, pageUrl, env, res.headers.get("last-modified"), css);
      if ("twin" in again) { result = again; prerendered = true; }
    }
  }
  if ("skip" in result) {
    const out = new Response(result.html, res);
    out.headers.delete("content-length");
    out.headers.set("x-twinpage", result.skip);
    return { response: out, served: "html", reason: result.skip };
  }

  const { markdown, tokens } = result.twin;
  const headers = twinHeaders(cfg, tokens, pageUrl);
  if (prerendered) {
    // renders are slow and cost browser time: keep them longer
    const ttl = Number.parseInt(env.PRERENDER_TTL ?? "", 10) || 21_600;
    headers.set("cache-control", `public, max-age=${ttl}`);
    headers.set("x-twinpage-rendered", "js");
  }
  const etag = res.headers.get("etag");
  const lm = res.headers.get("last-modified");
  if (etag) headers.set("x-twinpage-origin-etag", etag);
  if (lm) headers.set("last-modified", lm);
  const twin = new Response(markdown, { status: 200, headers });

  const cc = res.headers.get("cache-control") ?? "";
  const cacheable = cfg.cacheTtl > 0 && !res.headers.has("set-cookie") && !/private|no-store/i.test(cc);
  if (cacheable) ctx.waitUntil(putCached(key, twin.clone()).catch(() => {}));

  return { response: twin, served: "twin", tokens, bytes: new TextEncoder().encode(markdown).length, sourceBytes: result.sourceBytes, reason: prerendered ? "prerendered" : "built" };
}


/** Browser renders cost time and money: at most PRERENDER_DAILY (default 200) per site per day. */
export async function renderAllowed(env: Env): Promise<boolean> {
  if (!env.DB) return true;
  const cap = Number.parseInt(env.PRERENDER_DAILY ?? "", 10);
  return usageTake(env, env.DB, "prerender", Number.isFinite(cap) && cap >= 0 ? cap : 200).catch(() => true);
}

/**
 * Default mode ("request"): an AI crawler asking for a normal page gets that page as it is,
 * unless the page is JavaScript-only (crawlers don't run JavaScript). Then it gets the same page
 * rendered in a browser: same HTML, same content, nothing added. Returns null to pass through.
 */
export async function serveRendered(request: Request, cls: Classification, cfg: Config, env: Env, ctx: ExecutionContext): Promise<TwinOutcome | null> {
  if (!prerenderEnabled(env)) return null;
  const publicUrl = new URL(request.url);
  const site = (env.SITE ?? "").toLowerCase();
  if (site && publicUrl.hostname !== site && publicUrl.hostname !== `www.${site}` && `www.${publicUrl.hostname}` !== site) return null;
  const key = cacheKey(publicUrl, cls.sourcePath, "rendered-v1");
  const hit = await getCached(key);
  if (hit) { const out = new Response(hit.body, hit); out.headers.set("x-twinpage-cache", "hit"); return { response: out, served: "html", reason: "rendered" }; }
  const res = await fetchOriginHtml(publicUrl, cls.sourcePath, cfg);
  if (res.status !== 200 || !isHtml(res)) { await res.body?.cancel(); return null; }
  const html = await res.text();
  const pageUrl = new URL(publicUrl.origin + cls.sourcePath);
  const ex = await extract(html, pageUrl);
  if (ex.textLength >= SPA_MIN_TEXT) {
    // the page already has its text: hand back exactly what the origin sent
    const out = new Response(html, res);
    out.headers.delete("content-length"); out.headers.delete("content-encoding");
    return { response: out, served: "html", reason: "has-text" };
  }
  if (!(await renderAllowed(env))) return null;
  const rendered = await renderHtml(env, publicUrl.origin + cls.sourcePath + publicUrl.search);
  if (!rendered) return null;
  const ttl = Number.parseInt(env.PRERENDER_TTL ?? "", 10) || 21_600;
  const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": `public, max-age=${ttl}`, "x-twinpage": "rendered", vary: "user-agent", link: `<${pageUrl.toString()}>; rel="canonical"` });
  ctx.waitUntil(putCached(key, new Response(rendered, { headers })).catch(() => {}));
  return { response: new Response(rendered, { headers }), served: "html", reason: "rendered" };
}

const CSS_MAX = 600_000;
/**
 * The page's own stylesheets (at most 2; web fonts skipped), so the converter knows which
 * elements the layout shows on their own line ("Your site<small>unchanged</small>").
 * Cached for a day. Any failure just means no CSS: the twin is built as before.
 */
export async function pageCss(html: string, publicUrl: URL, cfg: Config): Promise<string> {
  try {
    const hrefs = [...html.slice(0, 300_000).matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
      .filter((t) => /\brel\s*=\s*["']?stylesheet/i.test(t))
      .map((t) => t.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g, "&"))
      .filter((h): h is string => !!h);
    const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
    const out: string[] = [];
    for (const href of hrefs.slice(0, 4)) {
      if (out.length >= 2) break;
      let u: URL;
      try { u = new URL(href, publicUrl); } catch { continue; }
      if (u.protocol !== "https:" || /(^|\.)(fonts\.googleapis\.com|use\.typekit\.net|fonts\.bunny\.net)$/i.test(u.hostname)) continue;
      const key = new Request(`https://css.twinpage.internal/?u=${encodeURIComponent(u.toString())}`);
      const hit = await cache?.match(key).catch(() => undefined);
      if (hit) { out.push(await hit.text()); continue; }
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 3000);
      const r = await (u.host === publicUrl.host
        ? fetchOriginPath(publicUrl, u.pathname + u.search, cfg, "text/css")
        : fetch(u.toString(), { headers: { accept: "text/css", "user-agent": "Mozilla/5.0 (compatible; Twinpage/1.0; +https://twinpage.dev)" }, signal: ctrl.signal })
      ).catch(() => null).finally(() => clearTimeout(t));
      if (!r) continue;
      if (!r.ok || !/css/i.test(r.headers.get("content-type") ?? "")) { await r.body?.cancel(); continue; }
      const css = (await r.text()).slice(0, CSS_MAX);
      out.push(css);
      await cache?.put(key, new Response(css, { headers: { "content-type": "text/css", "cache-control": "max-age=86400" } })).catch(() => {});
    }
    return out.join("\n");
  } catch {
    return "";
  }
}
