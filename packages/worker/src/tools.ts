// SPDX-License-Identifier: MIT
/**
 * Free public tools on twinpage.dev (no account):
 * - llms.txt generator: builds an llms.txt for any public site from its sitemap
 *   and page titles/descriptions, linking to the normal page URLs.
 * - AI bot checker: which AI bots a site's robots.txt blocks, plus one indicative
 *   request as a browser and as GPTBot to spot firewall blocks.
 * Only public http(s) URLs. Stays well under the Workers subrequest limit.
 */
import { AI_BOTS, SEARCH_CRAWLERS, type BotCategory } from "./bots";
import { parseSitemap, renderLlmsTxt, mapLimit, type PageInfo } from "./llms";
import { GRADER_HEADER, publicUrl, robotsBlocks } from "./readiness";
import { readMeta } from "./transform/extract";

const UA = "Mozilla/5.0 (compatible; TwinpageTools/1.0; +https://twinpage.dev)";
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const GPTBOT_UA = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot";
const TIMEOUT_MS = 8000;
/** pages whose title/description are read; the rest get a title from the URL */
export const GEN_META_PAGES = 25;
export const GEN_MAX_URLS = 200;
const MAX_CHILD_SITEMAPS = 3;
const SKIP = /\.(xml|pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|json|txt|zip|mp4|mp3|woff2?)$/i;

interface Got { status: number; type: string; text: string; finalUrl: string }

const MAX_BYTES = 2_000_000;

/** Read at most `max` bytes of a body (a huge or endless response can't exhaust memory). */
async function capped(r: Response, max = MAX_BYTES): Promise<string> {
  if (!r.body) return "";
  const reader = r.body.getReader(); const dec = new TextDecoder(); let out = "", n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength; out += dec.decode(value, { stream: true });
    if (n >= max) { await reader.cancel().catch(() => {}); break; }
  }
  return out.slice(0, max);
}

/** GET a public URL; every redirect hop is re-checked, so nothing can bounce us to a non-public or Twinpage host. */
async function get(url: string, fetcher: typeof fetch, ua = UA, accept = "*/*"): Promise<Got> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let cur = url;
    for (let hop = 0; hop < 5; hop++) {
      if (!publicUrl(cur)) return { status: 0, type: "", text: "", finalUrl: cur };
      const r = await fetcher(cur, { headers: { "user-agent": ua, accept, [GRADER_HEADER]: "1" }, redirect: "manual", signal: ctrl.signal });
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (loc) { await r.body?.cancel(); cur = new URL(loc, cur).toString(); continue; }
      const text = (r.headers.get("content-type") ?? "").match(/text|json|xml|markdown/) ? await capped(r) : (await r.body?.cancel(), "");
      return { status: r.status, type: r.headers.get("content-type") ?? "", text, finalUrl: cur };
    }
    return { status: 0, type: "", text: "", finalUrl: cur };
  } catch {
    return { status: 0, type: "", text: "", finalUrl: url };
  } finally { clearTimeout(t); }
}

export class ToolError extends Error {}

function target(input: string): URL {
  const u = publicUrl(input);
  if (!u) throw new ToolError("enter a public website address, like example.com");
  return new URL(u.origin);
}

// ---------------- llms.txt generator ----------------

export interface LlmsResult {
  url: string;
  /** the site already serves its own llms.txt */
  existing: { found: boolean; preview?: string };
  sitemap: { found: boolean; urls: number; truncated: boolean };
  pagesRead: number;
  llmsTxt: string;
  checkedAt: number;
}

export async function generateLlmsTxt(input: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<LlmsResult> {
  let origin = target(input);
  const home = await get(origin.toString(), fetcher, UA, "text/html,*/*;q=0.8");
  if (home.status === 0) throw new ToolError(`couldn't reach ${origin.host}`);
  if (home.status >= 400) throw new ToolError(`${origin.host} answered HTTP ${home.status}`);
  try { const f = new URL(home.finalUrl); if (f.host !== origin.host && publicUrl(f.toString())) origin = new URL(f.origin); } catch { /* keep */ }
  const hosts = new Set([origin.host, origin.host.startsWith("www.") ? origin.host.slice(4) : `www.${origin.host}`]);

  const [existing, robots] = await Promise.all([get(`${origin.origin}/llms.txt`, fetcher, UA, "text/plain,text/markdown,*/*"), get(`${origin.origin}/robots.txt`, fetcher, UA, "text/plain")]);
  const hasOwn = existing.status === 200 && /^\s*#\s+\S/.test(existing.text) && !/<html/i.test(existing.text.slice(0, 500));

  // sitemap: /sitemap.xml, else the ones listed in robots.txt (one level of sitemap index)
  const roots = [`${origin.origin}/sitemap.xml`];
  const ownUrl = (l: string) => { try { const u = new URL(l); return /^https?:$/.test(u.protocol) && hosts.has(u.host.toLowerCase()) && !!publicUrl(u.toString()); } catch { return false; } };
  if (robots.status === 200) for (const m of robots.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)) if (ownUrl(m[1])) roots.push(m[1]);
  const paths: string[] = [];
  const seen = new Set<string>();
  let truncated = false;
  const toPath = (loc: string) => { try { const u = new URL(loc); return hosts.has(u.host.toLowerCase()) && u.pathname.startsWith("/") && !u.pathname.startsWith("//") && !/[\\]/.test(u.pathname) && !SKIP.test(u.pathname) ? u.pathname + u.search : null; } catch { return null; } };
  const tried = new Set<string>();
  const queue = [...new Set(roots)].slice(0, 3);
  let children = 0;
  while (queue.length) {
    const loc = queue.shift()!;
    if (tried.has(loc)) continue;
    tried.add(loc);
    const doc = await get(loc, fetcher, UA, "application/xml,text/xml,*/*;q=0.5");
    if (doc.status !== 200 || !/<(urlset|sitemapindex)[\s>]/i.test(doc.text)) continue;
    const { kind, locs } = parseSitemap(doc.text);
    if (kind === "index") { for (const l of locs) if (ownUrl(l) && children++ < MAX_CHILD_SITEMAPS) queue.push(l); continue; }
    for (const l of locs) {
      const p = toPath(l);
      if (!p || seen.has(p)) continue;
      if (paths.length >= GEN_MAX_URLS) { truncated = true; queue.length = 0; break; }
      seen.add(p); paths.push(p);
    }
  }

  const list = paths.length ? [...paths] : ["/"];
  if (!list.includes("/")) list.unshift("/");
  const meta = new Map<string, { title?: string; description?: string }>();
  const homeMeta = await readMeta(home.text);
  meta.set("/", { title: homeMeta.title || homeMeta.ogTitle, description: homeMeta.description || homeMeta.ogDescription });
  const toRead = list.filter((p) => p !== "/").slice(0, GEN_META_PAGES - 1);
  await mapLimit(toRead, 6, async (p) => {
    const r = await get(origin.origin + p, fetcher, UA, "text/html,*/*;q=0.8");
    if (r.status === 200 && /html/i.test(r.type)) {
      const m = await readMeta(r.text);
      meta.set(p, { title: m.title || m.ogTitle, description: m.description || m.ogDescription });
    }
  });

  const info = (p: string): PageInfo => ({ path: p, ...(meta.get(p) ?? {}) });
  const h = info("/");
  const llmsTxt = renderLlmsTxt(origin.origin, { title: cleanTitle(h.title) || origin.host, description: h.description }, list.map(info), { markdownLinks: false });
  return {
    url: origin.origin + "/",
    existing: hasOwn ? { found: true, preview: existing.text.slice(0, 600) } : { found: false },
    sitemap: { found: paths.length > 0, urls: paths.length, truncated },
    pagesRead: meta.size,
    llmsTxt,
    checkedAt: now,
  };
}

/** "Home | Acme" -> "Acme"-ish: drop a leading "Home" segment only */
function cleanTitle(t?: string): string | undefined {
  if (!t) return t;
  return t.replace(/^\s*home\s*[|\-–—·:]\s*/i, "").trim() || t;
}

// ---------------- AI bot checker ----------------

export interface BotRow { name: string; vendor: string; category: BotCategory | "search-engine"; blocked: boolean }
export interface BotCheck {
  url: string;
  robots: { status: number; found: boolean; contentSignal?: string };
  bots: BotRow[];
  searchEngines: BotRow[];
  /** one request as a browser and one with GPTBot's user agent (indicative only) */
  live: { browser: number; gptbot: number; differs: boolean };
  summary: { blocked: number; total: number; blockedOnDemand: number; blockedSearch: number; blockedTraining: number };
  checkedAt: number;
}

export async function checkBots(input: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<BotCheck> {
  let origin = target(input);
  const browser = await get(origin.toString(), fetcher, BROWSER_UA, "text/html,*/*;q=0.8");
  if (browser.status === 0) throw new ToolError(`couldn't reach ${origin.host}`);
  try { const f = new URL(browser.finalUrl); if (f.host !== origin.host && publicUrl(f.toString())) origin = new URL(f.origin); } catch { /* keep */ }
  const [robots, gpt] = await Promise.all([get(`${origin.origin}/robots.txt`, fetcher, UA, "text/plain"), get(origin.toString(), fetcher, GPTBOT_UA, "text/html,*/*;q=0.8")]);
  const found = robots.status === 200 && !/<html/i.test(robots.text.slice(0, 500));
  const text = found ? robots.text : "";
  const signal = text.match(/^\s*content-signal\s*:\s*(.+)$/im)?.[1]?.trim();
  const bots: BotRow[] = AI_BOTS.map((b) => ({ name: b.name, vendor: b.vendor, category: b.category, blocked: found && robotsBlocks(text, b.name) }));
  const searchEngines: BotRow[] = SEARCH_CRAWLERS.filter((s) => ["Googlebot", "Bingbot", "Applebot", "DuckDuckBot"].includes(s.name))
    .map((s) => ({ name: s.name, vendor: s.vendor, category: "search-engine" as const, blocked: found && robotsBlocks(text, s.name) }));
  const n = (c: BotCategory) => bots.filter((b) => b.blocked && b.category === c).length;
  return {
    url: origin.origin + "/",
    robots: { status: robots.status, found, ...(signal ? { contentSignal: signal.slice(0, 200) } : {}) },
    bots,
    searchEngines,
    live: { browser: browser.status, gptbot: gpt.status, differs: ok(browser.status) && !ok(gpt.status) },
    summary: { blocked: bots.filter((b) => b.blocked).length, total: bots.length, blockedOnDemand: n("on-demand"), blockedSearch: n("search"), blockedTraining: n("training") },
    checkedAt: now,
  };
}

const ok = (s: number) => s >= 200 && s < 400;
