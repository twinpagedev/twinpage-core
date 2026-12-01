// SPDX-License-Identifier: MIT
/**
 * AI-readiness score: how well a site works for AI crawlers and agents.
 * Used by the dashboard (your own site) and the free public grader.
 * About 7 subrequests per grade. Only public http(s) URLs.
 */
import { extract } from "./transform/extract";

export interface Check { id: string; label: string; ok: boolean; weight: number; detail: string; fix: string; twinpageFixes: boolean }
export interface Grade { url: string; score: number; grade: "A" | "B" | "C" | "D" | "F"; checks: Check[]; checkedAt: number }

const AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "PerplexityBot", "Google-Extended", "Applebot-Extended", "CCBot"];
const UA = "Mozilla/5.0 (compatible; TwinpageGrader/1.0; +https://twinpage.dev)";
/** Sent with every grader request so Twinpage sites don't count it as traffic. */
export const GRADER_HEADER = "x-twinpage-grader";
const TIMEOUT_MS = 8000;

/** Reject URLs that aren't public websites (no IPs, no localhost, no odd ports). */
export function publicUrl(input: string): URL | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || (u.port && u.port !== "443" && u.port !== "80")) return null;
  const h = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || /(^|\.)(localhost|local|internal|lan|home|corp|test|invalid|example)$/.test(h)) return null;
  // never our own infrastructure (app., edge., workers.dev): the apex marketing site is fine to check
  if (/\.twinpage\.dev$|(^|\.)workers\.dev$/.test(h)) return null;
  return new URL(`${u.protocol}//${h}${u.pathname || "/"}`);
}

async function get(url: string, fetcher: typeof fetch, headers: Record<string, string> = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let cur = url;
    for (let hop = 0; hop < 5; hop++) {
      // every hop must stay a public, non-Twinpage address
      if (!publicUrl(cur)) return { status: 0, type: "", text: "", finalUrl: cur };
      const r = await fetcher(cur, { headers: { "user-agent": UA, [GRADER_HEADER]: "1", ...headers }, redirect: "manual", signal: ctrl.signal });
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (loc) { await r.body?.cancel(); cur = new URL(loc, cur).toString(); continue; }
      let text = "";
      if ((r.headers.get("content-type") ?? "").match(/text|json|xml|markdown/) && r.body) {
        const reader = r.body.getReader(); const dec = new TextDecoder(); let n = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.byteLength; text += dec.decode(value, { stream: true }); if (n >= 1_500_000) { await reader.cancel().catch(() => {}); break; } }
        text = text.slice(0, 1_500_000);
      } else await r.body?.cancel();
      return { status: r.status, type: r.headers.get("content-type") ?? "", text, finalUrl: cur };
    }
    return { status: 0, type: "", text: "", finalUrl: cur };
  } catch {
    return { status: 0, type: "", text: "", finalUrl: url };
  } finally { clearTimeout(t); }
}

/** Is `bot` blocked from "/" by robots.txt? (group matching by user-agent, longest Disallow/Allow for "/") */
export function robotsBlocks(robots: string, bot: string): boolean {
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === "disallow" || key === "allow")) cur.rules.push({ allow: key === "allow", path: val });
    }
  }
  const b = bot.toLowerCase();
  const group = groups.find((g) => g.agents.some((a) => a !== "*" && b.includes(a))) ?? groups.find((g) => g.agents.includes("*"));
  if (!group) return false;
  let best: { allow: boolean; len: number } | null = null;
  for (const r of group.rules) {
    if (!r.path) continue; // "Disallow:" empty = allow all
    if (r.path === "/" || r.path === "/*") {
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
    }
  }
  return !!best && !best.allow;
}

export async function gradeSite(input: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Grade> {
  const u = publicUrl(input);
  if (!u) throw new Error("enter a public website address, like example.com");
  const origin = u.origin;
  const [home, md, crawler, robots, sitemap, llms, agentCard] = await Promise.all([
    get(u.toString(), fetcher, { accept: "text/html" }),
    get(u.toString(), fetcher, { accept: "text/markdown" }),
    // what an AI crawler gets with its normal request (crawlers don't ask for markdown)
    get(u.toString(), fetcher, { accept: "text/html,*/*;q=0.8", "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)" }),
    get(`${origin}/robots.txt`, fetcher),
    get(`${origin}/sitemap.xml`, fetcher),
    get(`${origin}/llms.txt`, fetcher),
    get(`${origin}/.well-known/mcp.json`, fetcher),
  ]);
  if (home.status === 0) throw new Error("couldn't reach that site");
  const html = /html/i.test(home.type) ? home.text : "";
  // what an AI crawler can read: its own request (a rendered copy counts), else the normal page
  const botHtml = /html/i.test(crawler.type) && crawler.status === 200 ? crawler.text : html;
  const ex = botHtml ? await extract(botHtml, new URL(crawler.finalUrl || home.finalUrl)) : null;
  const robotsOk = robots.status === 200 && /user-agent/i.test(robots.text);
  const blocked = robotsOk ? AI_BOTS.filter((b) => robotsBlocks(robots.text, b)) : [];
  const jsonLd = /<script[^>]+type=["']?application\/ld\+json/i.test(html);
  const title = /<title[^>]*>\s*[^<\s][^<]*<\/title>/i.test(html);
  const desc = /<meta[^>]+name=["']description["'][^>]*content=["'][^"']{20,}/i.test(html) || /<meta[^>]+content=["'][^"']{20,}["'][^>]*name=["']description["']/i.test(html);
  const checks: Check[] = [
    { id: "reachable", label: "Homepage loads", ok: home.status === 200, weight: 10, detail: `HTTP ${home.status}`, fix: "Make sure your homepage returns 200 to bots (no bot walls or login).", twinpageFixes: false },
    { id: "https", label: "Served over HTTPS", ok: home.finalUrl.startsWith("https://"), weight: 5, detail: new URL(home.finalUrl).protocol, fix: "Serve your site over HTTPS.", twinpageFixes: false },
    { id: "no-js", label: "Readable by AI crawlers (no JavaScript)", ok: !!ex && ex.textLength >= 200, weight: 20, detail: ex ? `${ex.textLength} characters of text in the HTML GPTBot gets` : "no HTML", fix: "AI crawlers don't run JavaScript. Pre-render your pages so the text is in the HTML.", twinpageFixes: true },
    { id: "ai-bots", label: "AI crawlers allowed in robots.txt", ok: blocked.length === 0, weight: 15, detail: blocked.length ? `blocks ${blocked.join(", ")}` : robotsOk ? "no AI crawler blocked" : "no robots.txt (everything allowed)", fix: "Remove Disallow rules for the AI crawlers you want to be found by (GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot).", twinpageFixes: false },
    { id: "content-signals", label: "Content Signals declared", ok: /content-signal\s*:/i.test(robots.text), weight: 5, detail: /content-signal\s*:/i.test(robots.text) ? "found in robots.txt" : "not found", fix: "Add a Content-Signal line to robots.txt (search=yes, ai-input=yes, ai-train=yes/no) to state how AI may use your content.", twinpageFixes: true },
    { id: "markdown", label: "Markdown when an agent asks", ok: /markdown/i.test(md.type), weight: 15, detail: md.type ? `Accept: text/markdown → ${md.type.split(";")[0]}` : "no response", fix: "Serve a clean markdown version of each page when an agent asks for it (some hosts, like Framer and Cloudflare, can do this).", twinpageFixes: true },
    { id: "llms", label: "llms.txt", ok: llms.status === 200 && llms.text.trim().length > 20 && !/<html/i.test(llms.text), weight: 5, detail: llms.status === 200 ? "found" : `HTTP ${llms.status}`, fix: "Publish /llms.txt: a short map of your key pages for AI.", twinpageFixes: true },
    { id: "sitemap", label: "Sitemap", ok: sitemap.status === 200 && /<(urlset|sitemapindex)/i.test(sitemap.text), weight: 5, detail: sitemap.status === 200 ? "found" : `HTTP ${sitemap.status}`, fix: "Publish /sitemap.xml so crawlers find every page.", twinpageFixes: false },
    { id: "meta", label: "Title and description", ok: title && desc, weight: 5, detail: `${title ? "title ✓" : "no title"} · ${desc ? "description ✓" : "no description"}`, fix: "Give every page a clear <title> and meta description: AI answers quote them.", twinpageFixes: false },
    { id: "schema", label: "Structured data (JSON-LD)", ok: jsonLd, weight: 10, detail: jsonLd ? "found" : "none on the homepage", fix: "Add JSON-LD (Organization / LocalBusiness / Product) so AI gets your facts right.", twinpageFixes: true },
    { id: "agent-endpoint", label: "Agent endpoint (MCP)", ok: agentCard.status === 200 && /json/i.test(agentCard.type), weight: 5, detail: agentCard.status === 200 ? "found at /.well-known/mcp.json" : "none at /.well-known/mcp.json", fix: "Give AI agents an MCP endpoint so they can ask questions and send enquiries, not just read.", twinpageFixes: true },
  ];
  const total = checks.reduce((a, c) => a + c.weight, 0);
  const score = Math.round((checks.reduce((a, c) => a + (c.ok ? c.weight : 0), 0) / total) * 100);
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
  return { url: u.toString(), score, grade, checks, checkedAt: now };
}

/** All JSON-LD objects on a page, flattening @graph and arrays. */
export function jsonLdObjects(html: string): Array<Record<string, any>> {
  const out: Array<Record<string, any>> = [];
  for (const m of html.matchAll(/<script[^>]+type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (v: any) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { out.push(v); if (v["@graph"]) walk(v["@graph"]); } };
      walk(JSON.parse(m[1].trim()));
    } catch { /* invalid JSON-LD block */ }
  }
  return out;
}
const isType = (o: Record<string, any>, t: string) => ([] as string[]).concat(o["@type"] ?? []).some((x) => String(x).toLowerCase() === t.toLowerCase());

/** AI shopping readiness for one product page (ChatGPT shopping, Google AI Mode, Perplexity read Product data). */
export async function gradeProduct(input: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Grade> {
  const u = publicUrl(input);
  if (!u) throw new Error("enter a public product page address");
  const page = await get(u.toString(), fetcher, { accept: "text/html" });
  if (page.status === 0) throw new Error("couldn't reach that page");
  const html = /html/i.test(page.type) ? page.text : "";
  const ex = html ? await extract(html, new URL(page.finalUrl)) : null;
  const product = jsonLdObjects(html).find((o) => isType(o, "Product") || isType(o, "ProductGroup"));
  const offers = ([] as any[]).concat(product?.offers ?? []).flatMap((o) => (o?.offers ? [].concat(o.offers) : [o]))[0] ?? {};
  const has = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";
  const c = (id: string, label: string, ok: boolean, weight: number, detail: string, fix: string): Check => ({ id, label, ok, weight, detail, fix, twinpageFixes: false });
  const checks: Check[] = [
    c("reachable", "Page loads", page.status === 200, 10, `HTTP ${page.status}`, "Make sure the product page returns 200 to bots."),
    c("no-js", "Readable without JavaScript", !!ex && ex.textLength >= 200, 15, ex ? `${ex.textLength} characters of text in the HTML` : "no HTML", "Pre-render the product page so name, price and description are in the HTML (Twinpage does this for AI bots)."),
    c("product", "Product structured data", !!product, 20, product ? "Product JSON-LD found" : "no Product JSON-LD", "Add schema.org Product JSON-LD (most shop platforms have a setting or app for this)."),
    c("price", "Price and currency", has(offers.price ?? offers.lowPrice) && has(offers.priceCurrency), 15, has(offers.price ?? offers.lowPrice) ? `${offers.price ?? offers.lowPrice} ${offers.priceCurrency ?? "(no currency)"}` : "no price", "Add offers.price and offers.priceCurrency."),
    c("availability", "Stock status", has(offers.availability), 10, has(offers.availability) ? String(offers.availability).replace(/^https?:\/\/schema\.org\//, "") : "missing", "Add offers.availability (InStock, OutOfStock, PreOrder)."),
    c("ids", "Product identifiers (GTIN / SKU / MPN)", has(product?.gtin ?? product?.gtin13 ?? product?.gtin12 ?? product?.gtin14 ?? product?.gtin8 ?? product?.sku ?? product?.mpn), 10, product?.gtin13 ?? product?.gtin ?? product?.sku ?? product?.mpn ?? "missing", "Add gtin (best), or sku/mpn, so AI shopping can match the product."),
    c("brand", "Brand", has(product?.brand?.name ?? product?.brand), 5, String(product?.brand?.name ?? product?.brand ?? "missing"), "Add brand.name."),
    c("image", "Image", has(product?.image), 5, has(product?.image) ? "found" : "missing", "Add at least one product image URL."),
    c("description", "Description", has(product?.description), 5, has(product?.description) ? "found" : "missing", "Add a plain-text description."),
    c("shipping-returns", "Shipping and returns", has(offers.shippingDetails) || has(offers.hasMerchantReturnPolicy) || has(product?.hasMerchantReturnPolicy), 5, has(offers.shippingDetails) || has(offers.hasMerchantReturnPolicy) ? "found" : "missing", "Add shippingDetails and hasMerchantReturnPolicy: AI shopping answers compare them."),
  ];
  const total = checks.reduce((a, x) => a + x.weight, 0);
  const score = Math.round((checks.reduce((a, x) => a + (x.ok ? x.weight : 0), 0) / total) * 100);
  return { url: u.toString(), score, grade: score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F", checks, checkedAt: now };
}
