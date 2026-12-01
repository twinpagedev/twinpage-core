// SPDX-License-Identifier: MIT
/**
 * /llms.txt and /llms-full.txt, generated from the origin sitemap (§6.3).
 *
 * Subrequest budget: a Worker invocation may make at most 50 subrequests on the
 * Workers Free plan, and fetch() *and* Cache API calls both count. Every
 * outgoing call here draws from one per-invocation Budget (SUBREQUEST_BUDGET),
 * leaving headroom for the passthrough fallback. Page titles are
 * cached 24h; pages not fetched yet fall back to a title from the URL slug, and
 * a partial file is cached only briefly so it fills in over a few requests.
 */
import type { Config, Env } from "./env";
import { twinPath } from "./classify";
import { cacheKey, getCached, putCached } from "./cache";
import { fetchOriginHtml, fetchOriginPath, isHtml, originUrlFor } from "./origin";
import { readMeta } from "./transform/extract";
import { buildTwinFromResponse } from "./twin";

export const MAX_URLS = 500;
const MAX_CHILD_SITEMAPS = 5;
/** Max subrequests (fetch + Cache API) one llms request may use. Free plan limit is 50. */
export const SUBREQUEST_BUDGET = 40;
/** kept for compatibility: page fetches can never exceed the total budget */
export const LLMS_FETCH_BUDGET = SUBREQUEST_BUDGET;

export class Budget {
  constructor(public left: number = SUBREQUEST_BUDGET) {}
  /** take n subrequests; false when the budget is exhausted */
  take(n = 1): boolean {
    if (this.left < n) return false;
    this.left -= n;
    return true;
  }
}
const CONCURRENCY = 4;
const META_TTL = 24 * 3600;
const PARTIAL_TTL = 300;
const SKIP_EXT = /\.(xml|pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|json|txt|zip|mp4|mp3|woff2?)$/i;

export interface PageInfo {
  path: string;
  title?: string;
  description?: string;
}

// ---------- sitemap ----------

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .trim();
}

export function parseSitemap(xml: string): { kind: "index" | "urlset"; locs: string[] } {
  const kind = /<sitemapindex[\s>]/i.test(xml) ? "index" : "urlset";
  const locs = [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map((m) => decodeXml(m[1]));
  return { kind, locs };
}

/** Hosts whose sitemap URLs belong to this site (public, origin, www/apex twin). */
function siteHosts(publicUrl: URL, cfg: Config): Set<string> {
  const h = publicUrl.host.toLowerCase();
  const hosts = new Set([h, originUrlFor(publicUrl, cfg).host.toLowerCase()]);
  hosts.add(h.startsWith("www.") ? h.slice(4) : `www.${h}`);
  return hosts;
}

/** Turn a sitemap <loc> into a same-site path ("/pricing?x=1"), or null. */
export function locToPath(loc: string, hosts: Set<string>): string | null {
  let u: URL;
  try { u = new URL(loc); } catch { return null; }
  if (!hosts.has(u.host.toLowerCase())) return null;
  if (SKIP_EXT.test(u.pathname)) return null;
  return u.pathname + u.search;
}

async function fetchText(publicUrl: URL, path: string, cfg: Config, budget: Budget): Promise<string | null> {
  if (!budget.take()) return null;
  const res = await fetchOriginPath(publicUrl, path, cfg, "application/xml,text/xml,text/plain,*/*;q=0.5");
  if (res.status !== 200) return null;
  return res.text();
}

export async function sitemapPaths(publicUrl: URL, cfg: Config, budget: Budget = new Budget()): Promise<{ found: boolean; paths: string[] }> {
  const hosts = siteHosts(publicUrl, cfg);
  let roots = ["/sitemap.xml"];
  let xml = await fetchText(publicUrl, "/sitemap.xml", cfg, budget);
  if (xml === null || !/<(urlset|sitemapindex)[\s>]/i.test(xml)) {
    // robots.txt may point somewhere else
    const robots = await fetchText(publicUrl, "/robots.txt", cfg, budget);
    const listed = robots ? [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]) : [];
    roots = listed.map((l) => locToPathAny(l, hosts)).filter((p): p is string => !!p);
    xml = null;
  }

  const paths: string[] = [];
  const seen = new Set<string>();
  const queue: string[] = xml !== null ? [] : [...roots];
  let children = 0;
  const take = (doc: string) => {
    const { kind, locs } = parseSitemap(doc);
    for (const loc of locs) {
      if (kind === "index") {
        const p = locToPathAny(loc, hosts);
        if (p && children++ < MAX_CHILD_SITEMAPS) queue.push(p);
        continue;
      }
      const p = locToPath(loc, hosts);
      if (p && !seen.has(p) && paths.length < MAX_URLS) { seen.add(p); paths.push(p); }
    }
  };
  if (xml !== null) take(xml);
  while (queue.length && paths.length < MAX_URLS) {
    const doc = await fetchText(publicUrl, queue.shift()!, cfg, budget);
    if (doc) take(doc);
  }
  return { found: paths.length > 0, paths };
}

/** like locToPath but keeps .xml (for child sitemaps) */
function locToPathAny(loc: string, hosts: Set<string>): string | null {
  try {
    const u = new URL(loc);
    return hosts.has(u.host.toLowerCase()) ? u.pathname + u.search : null;
  } catch {
    return null;
  }
}

// ---------- helpers ----------

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  }));
  return out;
}

const ACRONYMS: Record<string, string> = {
  ai: "AI", it: "IT", api: "API", apis: "APIs", faq: "FAQ", faqs: "FAQs", seo: "SEO", ui: "UI", ux: "UX",
  crm: "CRM", hr: "HR", b2b: "B2B", b2c: "B2C", saas: "SaaS", mvp: "MVP", usa: "USA", uk: "UK", diy: "DIY",
};

export function slugTitle(path: string): string {
  const seg = path.split("?")[0].split("/").filter(Boolean).pop();
  if (!seg) return "Home";
  let s: string;
  try { s = decodeURIComponent(seg); } catch { s = seg; }
  const words = s.replace(/[-_]+/g, " ").trim().split(/\s+/).map((w) => ACRONYMS[w.toLowerCase()] ?? w);
  const out = words.join(" ");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const sectionName = (seg: string) => slugTitle(`/${seg}`);
const mdEscape = (s: string) => s.replace(/([\[\]\\])/g, "\\$1").replace(/\s+/g, " ").trim();

// ---------- page metadata (one cached map, 24h) ----------

type MetaMap = Record<string, { title?: string; description?: string }>;

async function readJsonCache<T>(key: Request, budget: Budget): Promise<T | undefined> {
  if (!budget.take()) return undefined;
  const hit = await getCached(key);
  return hit ? ((await hit.json()) as T) : undefined;
}

async function writeJsonCache(key: Request, value: unknown, ttl: number, budget: Budget): Promise<void> {
  if (!budget.take()) return;
  await putCached(key, new Response(JSON.stringify(value), { headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` } })).catch(() => {});
}

/** Fetch titles/descriptions for uncached paths, as far as the budget allows. */
async function fillMeta(publicUrl: URL, paths: string[], map: MetaMap, cfg: Config, budget: Budget): Promise<boolean> {
  const missing = paths.filter((p) => !(p in map));
  const reserve = 2; // map write + result write
  const allowed = Math.max(0, budget.left - reserve);
  const batch = missing.slice(0, allowed);
  budget.take(batch.length);
  await mapLimit(batch, CONCURRENCY, async (path) => {
    try {
      const u = new URL(path, publicUrl.origin);
      const res = await fetchOriginHtml(u, u.pathname, cfg);
      if (res.status === 200 && isHtml(res)) {
        const meta = await readMeta(await res.text());
        map[path] = { title: meta.title || meta.ogTitle, description: meta.description || meta.ogDescription };
      } else {
        await res.body?.cancel();
        map[path] = {}; // remembered, so a broken page is not refetched every build
      }
    } catch {
      /* not recorded: retried next build */
    }
  });
  return paths.every((p) => p in map);
}

// ---------- llms.txt ----------

export function renderLlmsTxt(origin: string, site: { title: string; description?: string }, pages: PageInfo[], opts: { markdownLinks?: boolean } = {}): string {
  const md = opts.markdownLinks !== false;
  const lines = [`# ${site.title}`, ""];
  if (site.description) lines.push(`> ${site.description.replace(/\s+/g, " ").trim()}`, "");

  const segOf = (p: string) => p.split("?")[0].split("/").filter(Boolean)[0];
  const depthOf = (p: string) => p.split("?")[0].split("/").filter(Boolean).length;
  const counts = new Map<string, number>();
  for (const p of pages) { const s = segOf(p.path); if (s) counts.set(s, (counts.get(s) ?? 0) + 1); }

  // A first segment becomes its own section when it has children or siblings;
  // standalone top-level pages (/pricing, /about) go under "Pages".
  const groups = new Map<string, PageInfo[]>();
  for (const p of pages) {
    const s = segOf(p.path);
    const own = s && (depthOf(p.path) > 1 || (counts.get(s) ?? 0) > 1);
    const g = own ? sectionName(s) : "Pages";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(p);
  }
  const order = ["Pages", ...[...groups.keys()].filter((k) => k !== "Pages")];
  for (const g of order) {
    const list = groups.get(g);
    if (!list?.length) continue;
    lines.push(`## ${g}`, "");
    for (const p of list) {
      const [pathname, search] = p.path.split(/(?=\?)/);
      const url = `${origin}${md ? twinPath(pathname) : pathname}${search ?? ""}`;
      const title = mdEscape(p.title || slugTitle(p.path));
      const desc = p.description ? `: ${p.description.replace(/\s+/g, " ").trim()}` : "";
      lines.push(`- [${title}](${url})${desc}`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

function textResponse(body: string, ttl: number, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": `public, max-age=${ttl}`,
      "x-twinpage": "llms",
      ...extra,
    },
  });
}

/** Origin's own file if it really has one (200 and not an HTML soft-404). */
export async function originOwn(publicUrl: URL, path: string, cfg: Config): Promise<Response | null> {
  const res = await fetchOriginPath(publicUrl, path, cfg, "text/plain,text/markdown,*/*;q=0.5");
  if (res.status === 200 && !isHtml(res)) return res;
  await res.body?.cancel();
  return null;
}

/**
 * Serve from cache; a cached PARTIAL build is still served immediately, and the
 * next slice of pages is fetched in the background so the file fills in.
 */
async function cachedOrBuild(key: Request, ctx: ExecutionContext, budget: Budget, build: () => Promise<Response>): Promise<Response> {
  budget.take();
  const hit = await getCached(key);
  if (hit) {
    if (hit.headers.has("x-twinpage-partial")) ctx.waitUntil(build().then(() => undefined).catch(() => {}));
    return hit;
  }
  return build();
}

export async function serveLlmsTxt(request: Request, cfg: Config, env: Env, ctx: ExecutionContext, budget: Budget = new Budget()): Promise<Response> {
  const publicUrl = new URL(request.url);
  budget.take();
  const own = await originOwn(publicUrl, "/llms.txt", cfg);
  if (own) return own;
  const key = cacheKey(publicUrl, "/llms.txt", "llms-v2");
  return cachedOrBuild(key, ctx, budget, () => buildLlmsTxt(publicUrl, key, cfg, budget));
}

async function buildLlmsTxt(publicUrl: URL, key: Request, cfg: Config, budget: Budget): Promise<Response> {
  const { paths } = await sitemapPaths(publicUrl, cfg, budget);
  const list = paths.length ? [...paths] : ["/"];
  if (!list.includes("/")) list.unshift("/");
  const mapKey = cacheKey(publicUrl, "/llms.txt", "meta-map-v1");
  const map = (await readJsonCache<MetaMap>(mapKey, budget)) ?? {};
  const before = Object.keys(map).length;
  const complete = await fillMeta(publicUrl, list, map, cfg, budget);
  if (Object.keys(map).length !== before) await writeJsonCache(mapKey, map, META_TTL, budget);

  const info = (p: string): PageInfo => ({ path: p, ...(map[p] ?? {}) });
  const home = info("/");
  const site = { title: home.title || publicUrl.host, description: home.description };
  const pages = (paths.length ? paths : list).map(info);

  const body = renderLlmsTxt(publicUrl.origin, site, pages);
  const res = textResponse(body, complete ? cfg.cacheTtl || 3600 : PARTIAL_TTL, complete ? {} : { "x-twinpage-partial": "1" });
  if (budget.take()) await putCached(key, res.clone()).catch(() => {});
  return res;
}

// ---------- llms-full.txt ----------

/** path -> twin markdown, or null for pages without a twin (error, SPA). */
type TwinMap = Record<string, string | null>;

async function fillTwins(publicUrl: URL, paths: string[], map: TwinMap, cfg: Config, env: Env, budget: Budget): Promise<boolean> {
  const missing = paths.filter((p) => !(p in map));
  const batch = missing.slice(0, Math.max(0, budget.left - 2));
  budget.take(batch.length);
  await mapLimit(batch, CONCURRENCY, async (path) => {
    try {
      const u = new URL(path, publicUrl.origin);
      const res = await fetchOriginHtml(u, u.pathname, cfg);
      if (res.status !== 200 || !isHtml(res)) { await res.body?.cancel(); map[path] = null; return; }
      const out = await buildTwinFromResponse(res, u, env);
      map[path] = "twin" in out ? out.twin.markdown : null;
    } catch {
      /* retried next build */
    }
  });
  return paths.every((p) => p in map);
}

export async function serveLlmsFullTxt(request: Request, cfg: Config, env: Env, ctx: ExecutionContext, budget: Budget = new Budget()): Promise<Response> {
  const publicUrl = new URL(request.url);
  budget.take();
  const own = await originOwn(publicUrl, "/llms-full.txt", cfg);
  if (own) return own;

  const key = cacheKey(publicUrl, "/llms-full.txt", "llms-full-v2");
  return cachedOrBuild(key, ctx, budget, () => buildLlmsFullTxt(publicUrl, key, cfg, env, budget));
}

async function buildLlmsFullTxt(publicUrl: URL, key: Request, cfg: Config, env: Env, budget: Budget): Promise<Response> {
  const { paths } = await sitemapPaths(publicUrl, cfg, budget);
  const list = (paths.length ? paths : ["/"]).slice(0, cfg.llmsFullMax);
  const mapKey = cacheKey(publicUrl, "/llms-full.txt", "twin-map-v2");
  const map = (await readJsonCache<TwinMap>(mapKey, budget)) ?? {};
  const before = Object.keys(map).length;
  const complete = await fillTwins(publicUrl, list, map, cfg, env, budget);
  if (Object.keys(map).length !== before) await writeJsonCache(mapKey, map, cfg.cacheTtl || 3600, budget);
  const body = list.map((p) => map[p]?.trim()).filter(Boolean).join("\n\n") + "\n";
  const res = textResponse(body, complete ? cfg.cacheTtl || 3600 : PARTIAL_TTL, complete ? {} : { "x-twinpage-partial": "1" });
  if (budget.take()) await putCached(key, res.clone()).catch(() => {});
  return res;
}
