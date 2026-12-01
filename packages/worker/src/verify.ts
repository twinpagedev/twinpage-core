// SPDX-License-Identifier: MIT
/**
 * Is a request that claims to be an AI or search crawler really from that company?
 * Checks the client IP against the IP lists the companies publish. The IP is only
 * compared in memory and never stored: a hit row gets verified = 1 (on the list),
 * 0 (not on the list: spoofed or a new range) or NULL (no published list / list unavailable).
 */
import type { Env } from "./env";

/** Official lists (bot name as in bots.ts → JSON URLs). Bots without a published list are not here. */
export const IP_LISTS: Record<string, string[]> = {
  GPTBot: ["https://openai.com/gptbot.json"],
  "OAI-SearchBot": ["https://openai.com/searchbot.json"],
  "ChatGPT-User": ["https://openai.com/chatgpt-user.json"],
  PerplexityBot: ["https://www.perplexity.com/perplexitybot.json", "https://perplexity.com/perplexitybot.json"],
  "Perplexity-User": ["https://www.perplexity.com/perplexity-user.json", "https://perplexity.com/perplexity-user.json"],
  ClaudeBot: ["https://claude.com/crawling/bots.json"],
  "Claude-User": ["https://claude.com/crawling/bots.json"],
  "Claude-SearchBot": ["https://claude.com/crawling/bots.json"],
  Googlebot: ["https://developers.google.com/static/search/apis/ipranges/googlebot.json"],
  Bingbot: ["https://www.bing.com/toolbox/bingbot.json"],
  Applebot: ["https://search.developer.apple.com/applebot.json"],
  CCBot: ["https://index.commoncrawl.org/ccbot.json"],
};

const CIDR = /^(?:\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}|[0-9a-f:]+:[0-9a-f:.]*\/\d{1,3})$/i;
const TTL = 86_400;
const mem = new Map<string, { at: number; prefixes: string[] | null }>();

/** Every CIDR string anywhere in a JSON document (formats differ by company). */
export function prefixesOf(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") { if (CIDR.test(v.trim())) out.push(v.trim()); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(doc);
  return out;
}

function v4(ip: string): number | null {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0;
  for (const x of p) { const b = Number(x); if (!/^\d{1,3}$/.test(x) || b > 255) return null; n = n * 256 + b; }
  return n;
}
function v6(ip: string): bigint | null {
  if (!ip.includes(":")) return null;
  let s = ip.toLowerCase();
  const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/); // ::ffff:1.2.3.4
  if (tail) { const n = v4(tail[1]); if (n === null) return null; s = s.slice(0, -tail[1].length) + ((n >>> 16).toString(16)) + ":" + ((n & 0xffff).toString(16)); }
  const [head, rest] = s.split("::");
  const a = head ? head.split(":") : [], b = rest !== undefined ? (rest ? rest.split(":") : []) : [];
  if (rest === undefined && a.length !== 8) return null;
  const groups = rest === undefined ? a : [...a, ...Array(8 - a.length - b.length).fill("0"), ...b];
  if (groups.length !== 8) return null;
  let n = 0n;
  for (const g of groups) { if (!/^[0-9a-f]{1,4}$/.test(g)) return null; n = (n << 16n) + BigInt(parseInt(g, 16)); }
  return n;
}

export function inCidr(ip: string, cidr: string): boolean {
  const [base, bitsS] = cidr.split("/");
  const bits = Number(bitsS);
  const a4 = v4(ip), b4 = v4(base);
  if (a4 !== null && b4 !== null) {
    if (bits < 0 || bits > 32) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return ((a4 & mask) >>> 0) === ((b4 & mask) >>> 0);
  }
  const a6 = v6(ip), b6 = v6(base);
  if (a6 === null || b6 === null || bits < 0 || bits > 128) return false;
  const shift = BigInt(128 - bits);
  return a6 >> shift === b6 >> shift;
}

type Fetcher = typeof fetch;

async function listFor(url: string, fetcher: Fetcher, now: number): Promise<string[] | null> {
  const m = mem.get(url);
  if (m && now - m.at < TTL * 1000) return m.prefixes;
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(`https://ranges.twinpage.internal/?u=${encodeURIComponent(url)}`);
  try {
    const hit = await cache?.match(key);
    if (hit) { const prefixes = (await hit.json()) as string[]; mem.set(url, { at: now, prefixes }); return prefixes; }
  } catch { /* cache unavailable */ }
  let prefixes: string[] | null = null;
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetcher(url, { headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; Twinpage/1.0; +https://twinpage.dev)" }, signal: ctrl.signal }).finally(() => clearTimeout(t));
    if (r.ok) { const p = prefixesOf(await r.json()); prefixes = p.length ? p : null; } else await r.body?.cancel();
  } catch { prefixes = null; }
  mem.set(url, { at: now, prefixes });
  if (prefixes) await cache?.put(key, new Response(JSON.stringify(prefixes), { headers: { "content-type": "application/json", "cache-control": `max-age=${TTL}` } })).catch(() => {});
  return prefixes;
}

/** 1 = IP on the company's published list, 0 = not on it, null = no list to check against. */
export async function verifyBot(bot: string, ip: string | null, fetcher: Fetcher = fetch, now = Date.now()): Promise<0 | 1 | null> {
  const urls = IP_LISTS[bot];
  if (!urls || !ip) return null;
  for (const url of urls) {
    const prefixes = await listFor(url, fetcher, now);
    if (prefixes) return prefixes.some((c) => inCidr(ip, c)) ? 1 : 0;
  }
  return null;
}

/**
 * The visitor's IP. Direct requests: Cloudflare's cf-connecting-ip. Sites connected through our
 * Cloudflare connector or a code snippet reach us via edge.twinpage.dev with the site key, and the
 * connector passes the visitor's IP in x-twinpage-client-ip (ORIGIN_MARK is only set for those sites).
 */
export function clientIp(request: Request, env: Env): string | null {
  if (env.ORIGIN_MARK) return request.headers.get("x-twinpage-client-ip")?.split(",")[0].trim() || null;
  return request.headers.get("cf-connecting-ip");
}

/** Tests only. */
export const _clearRanges = () => mem.clear();
