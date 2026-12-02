// SPDX-License-Identifier: MIT
/**
 * Structured data for AI: on the homepage, if the page has no JSON-LD of its
 * own, add one <script type="application/ld+json"> built from the brand fact
 * sheet (or the page's own title/description). Everyone gets the same HTML
 * (people, Google, AI), so every visitor gets the same page. SCHEMA="false" turns it off.
 * Any problem: the page is served unchanged.
 */
import type { Env } from "./env";
import { getFacts, jsonLd, type Facts } from "./facts";

const TTL = 300_000;
const cache = new Map<string, { facts: Facts | null; until: number }>();
export const _clearFactsCache = () => cache.clear();

export async function factsFor(env: Env): Promise<Facts | null> {
  if (!env.DB) return null;
  const k = env.SITE ?? "";
  const hit = cache.get(k);
  if (hit && hit.until > Date.now()) return hit.facts;
  const facts = await getFacts(env, env.DB).catch(() => null);
  cache.set(k, { facts, until: Date.now() + TTL });
  return facts;
}

export function schemaOn(env: Env): boolean {
  return (env.SCHEMA ?? "").trim().toLowerCase() === "true";
}

const titleCase = (s: string) => decodeURIComponent(s).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** JSON-LD for an inner page, from what's visible on it. Pure, for tests. */
export function pageJsonLd(url: URL, meta: { title?: string; description?: string; image?: string; ogType?: string; published?: string; modified?: string }, faq: Array<{ q: string; a: string }>, siteName?: string) {
  const origin = url.origin;
  const segs = url.pathname.split("/").filter(Boolean);
  const crumbs = [{ "@type": "ListItem", position: 1, name: siteName || url.hostname, item: `${origin}/` },
    ...segs.map((s, i) => ({ "@type": "ListItem", position: i + 2, name: i === segs.length - 1 && meta.title ? meta.title.split(/\s[|–—-]\s/)[0].trim() : titleCase(s), item: `${origin}/${segs.slice(0, i + 1).join("/")}` }))];
  const page: Record<string, unknown> = { "@type": "WebPage", "@id": `${url.href}#webpage`, url: url.href, isPartOf: { "@id": `${origin}/#website` }, breadcrumb: { "@id": `${url.href}#breadcrumb` } };
  if (meta.title) page.name = meta.title;
  if (meta.description) page.description = meta.description;
  const graph: Array<Record<string, unknown>> = [page, { "@type": "BreadcrumbList", "@id": `${url.href}#breadcrumb`, itemListElement: crumbs }];
  const articleish = meta.ogType === "article" || /^\/(blog|articles?|posts?|news|guides?|insights)\//.test(url.pathname);
  if (articleish && meta.title) {
    const art: Record<string, unknown> = { "@type": "Article", headline: meta.title.slice(0, 110), mainEntityOfPage: { "@id": `${url.href}#webpage` }, publisher: { "@id": `${origin}/#organization` } };
    if (meta.description) art.description = meta.description;
    if (meta.image) art.image = meta.image;
    if (meta.published) art.datePublished = meta.published;
    if (meta.modified) art.dateModified = meta.modified;
    graph.push(art);
  }
  if (faq.length >= 2) graph.push({ "@type": "FAQPage", mainEntity: faq.slice(0, 20).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
  return { "@context": "https://schema.org", "@graph": graph };
}

/** Add JSON-LD when the page has none: Organization on the homepage, WebPage/Article/FAQ elsewhere. */
export async function withSchema(request: Request, res: Response, env: Env): Promise<Response> {
  const u = new URL(request.url);
  if (!schemaOn(env) || request.method !== "GET" || res.status !== 200) return res;
  if (u.pathname !== "/") return withPageSchema(u, res, await factsFor(env));
  if (!/text\/html/i.test(res.headers.get("content-type") ?? "")) return res;
  const facts = await factsFor(env);
  let has = false;
  const meta: { title?: string; description?: string; image?: string } = {};
  let titleText = "";
  // first pass collects; we can only decide at </head>, so buffer the head via a single rewriter
  const rewriter = new HTMLRewriter()
    .on('script[type="application/ld+json"]', { element() { has = true; } })
    .on("title", { text(t) { titleText += t.text; } })
    .on('meta[name="description"]', { element(e) { meta.description = e.getAttribute("content") ?? undefined; } })
    .on('meta[property="og:image"]', { element(e) { meta.image = e.getAttribute("content") ?? undefined; } })
    .on("head", {
      element(e) {
        e.onEndTag((end) => {
          if (has) return;
          meta.title = titleText.trim() || undefined;
          const data = JSON.stringify(jsonLd(u.origin, facts, meta)).replace(/</g, "\\u003c");
          end.before(`<script type="application/ld+json" data-twinpage>${data}</script>`, { html: true });
        });
      },
    });
  const out = rewriter.transform(res);
  out.headers.delete("content-length");
  return out;
}


function withPageSchema(u: URL, res: Response, facts: Facts | null): Response {
  if (!/text\/html/i.test(res.headers.get("content-type") ?? "")) return res;
  if (/\.(md|txt|xml|json)$/i.test(u.pathname)) return res;
  let has = false;
  const meta: { title?: string; description?: string; image?: string; ogType?: string; published?: string; modified?: string } = {};
  let title = "";
  const faq: Array<{ q: string; a: string }> = [];
  let inDetails = false, inSummary = false, q = "", all = "";
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const out = new HTMLRewriter()
    .on('script[type="application/ld+json"]', { element() { has = true; } })
    .on("title", { text(t) { title += t.text; } })
    .on('meta[name="description"]', { element(e) { meta.description = e.getAttribute("content") ?? undefined; } })
    .on('meta[property="og:image"]', { element(e) { meta.image = e.getAttribute("content") ?? undefined; } })
    .on('meta[property="og:type"]', { element(e) { meta.ogType = e.getAttribute("content") ?? undefined; } })
    .on('meta[property="article:published_time"]', { element(e) { meta.published = e.getAttribute("content") ?? undefined; } })
    .on('meta[property="article:modified_time"]', { element(e) { meta.modified = e.getAttribute("content") ?? undefined; } })
    .on("details", {
      element(e) {
        inDetails = true; q = ""; all = "";
        e.onEndTag(() => {
          inDetails = false;
          const question = clean(q), answer = clean(all);
          if (question.length >= 8 && question.length <= 200 && answer.length >= 10) faq.push({ q: question, a: answer.slice(0, 1000) });
        });
      },
    })
    .on("details summary", { element(e) { inSummary = true; e.onEndTag(() => { inSummary = false; }); }, text(t) { q += t.text; } })
    .on("details *", { text(t) { if (inDetails && !inSummary) all += t.text; } })
    .on("body", {
      element(e) {
        e.onEndTag((end) => {
          if (has) return;
          meta.title = clean(title) || undefined;
          const data = JSON.stringify(pageJsonLd(u, meta, faq, facts?.name)).replace(/</g, "\\u003c");
          end.before(`<script type="application/ld+json" data-twinpage>${data}</script>`, { html: true });
        });
      },
    })
    .transform(res);
  out.headers.delete("content-length");
  return out;
}
