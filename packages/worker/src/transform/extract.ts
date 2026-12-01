// SPDX-License-Identifier: MIT
import { parse, type HTMLElement } from "node-html-parser";

export interface PageMeta {
  title?: string;
  ogTitle?: string;
  description?: string;
  ogDescription?: string;
  siteName?: string;
  canonical?: string;
  lang?: string;
  base?: string;
  modified?: string;
}

export interface Extracted {
  /** cleaned HTML of the main content region, absolute URLs */
  html: string;
  /** visible text length of the region (SPA detection) */
  textLength: number;
  meta: PageMeta;
  region: "main" | "article" | "role-main" | "body";
}

/** Elements that never carry readable page content. Removed in the streaming pass. */
const STRIP_STREAMING = [
  "script", "style", "noscript", "template", "svg", "math", "iframe", "object", "embed",
  "canvas", "video", "audio", "picture > source", "link", "form", "button", "select",
  "input", "textarea", "dialog",
].join(",");

/** Chrome / boilerplate removed from the chosen region. */
const BOILERPLATE = [
  "nav", "aside", "[role=navigation]", "[role=banner]", "[role=contentinfo]", "[role=complementary]",
  "[role=dialog]", "[role=alertdialog]", "[hidden]", "[aria-hidden=\"true\"]",
  // cookie / consent banners
  "#onetrust-consent-sdk", "#onetrust-banner-sdk", "#CybotCookiebotDialog", "#cookiebanner",
  "#cookie-banner", "#cookie-consent", "#cookie-notice", ".cookie-banner", ".cookie-consent",
  ".cookie-notice", ".cookieconsent", ".cc-window", ".cky-consent-container", "#usercentrics-root",
  "[data-cookieconsent]", '[aria-label*="cookie" i]',
  // Webflow conditional visibility, Framer navigation/footer layers
  ".w-condition-invisible", ".w-nav", '[data-framer-name="Navigation" i]', '[data-framer-name="Nav" i]',
  '[data-framer-name="Navbar" i]', '[data-framer-name="Footer" i]', '[data-framer-name="Cookie Banner" i]',
].join(",");

async function streamingPass(html: string): Promise<{ html: string; meta: PageMeta }> {
  const meta: PageMeta = {};
  let title = "";
  let inTitle = false;
  const rewriter = new HTMLRewriter()
    .on("html", { element: (e) => { meta.lang = e.getAttribute("lang") ?? undefined; } })
    .on("title", {
      element: (e) => {
        if (meta.title !== undefined) return;
        inTitle = true;
        e.onEndTag(() => { inTitle = false; meta.title = decode(title).trim(); });
      },
      text: (t) => { if (inTitle) title += t.text; },
    })
    .on("base[href]", { element: (e) => { meta.base ??= e.getAttribute("href") ?? undefined; } })
    .on("link[rel=canonical]", { element: (e) => { meta.canonical ??= e.getAttribute("href") ?? undefined; } })
    .on("meta", {
      element: (e) => {
        const key = (e.getAttribute("name") ?? e.getAttribute("property") ?? "").toLowerCase();
        const content = e.getAttribute("content");
        if (content == null) return;
        const v = decode(content).trim();
        if (key === "description") meta.description ??= v;
        else if (key === "og:title") meta.ogTitle ??= v;
        else if (key === "og:description") meta.ogDescription ??= v;
        else if (key === "og:site_name") meta.siteName ??= v;
        else if (key === "article:modified_time" || key === "og:updated_time") meta.modified ??= v;
      },
    })
    .on(STRIP_STREAMING, { element: (e) => { e.remove(); } })
    .onDocument({ comments: (c) => { c.remove(); } });
  const out = await rewriter.transform(new Response(html, { headers: { "content-type": "text/html" } })).text();
  return { html: out, meta };
}

function decode(s: string): string {
  // attribute values from HTMLRewriter are raw; decode the common entities
  return parse(`<p>${s}</p>`).text;
}

function absolutize(root: HTMLElement, base: URL) {
  for (const a of root.querySelectorAll("a")) {
    const href = a.getAttribute("href");
    if (!href || /^\s*(javascript|data|vbscript):/i.test(href)) {
      a.removeAttribute("href");
      continue;
    }
    try { a.setAttribute("href", new URL(href, base).toString()); } catch { a.removeAttribute("href"); }
  }
  for (const img of root.querySelectorAll("img")) {
    const alt = (img.getAttribute("alt") ?? "").trim();
    const src = img.getAttribute("src");
    if (!alt || !src || src.startsWith("data:")) { img.remove(); continue; }
    try { img.setAttribute("src", new URL(src, base).toString()); } catch { img.remove(); continue; }
    for (const k of ["srcset", "sizes", "loading", "decoding", "style", "class", "width", "height"]) img.removeAttribute(k);
  }
}

/** Framer server-renders every breakpoint; keep only the first variant of each group. */
function dedupeFramerVariants(root: HTMLElement) {
  for (const el of root.querySelectorAll(".ssr-variant")) {
    const prev = el.previousElementSibling;
    if (prev && prev.classList.contains("ssr-variant")) el.remove();
  }
}

const BLOCK = "h1,h2,h3,h4,h5,h6,p,div,section,article,ul,ol,li,table,blockquote,figure,img";

/**
 * Card links (<a><h3>Title</h3><p>Blurb</p></a>, very common on Framer and
 * Webflow) would collapse into one run-on link. Keep the blocks and move the
 * link onto the first heading (or first text block) instead.
 */
function unwrapBlockLinks(root: HTMLElement) {
  for (const a of root.querySelectorAll("a")) {
    if (!a.querySelector(BLOCK)) continue;
    const href = a.getAttribute("href");
    const target = a.querySelector("h1,h2,h3,h4,h5,h6") ?? a.querySelectorAll("p,div,li").find((e) => e.text.trim() && !e.querySelector(BLOCK));
    if (href && target && !target.querySelector("a")) {
      target.set_content(`<a href="${href.replace(/"/g, "&quot;")}">${target.innerHTML}</a>`);
    }
    // replace the anchor with its (now linked) children
    const inner = parse(`<div>${a.innerHTML}</div>`).firstChild as HTMLElement;
    a.replaceWith(...inner.childNodes);
  }
}

/**
 * Elements the page's own CSS lays out as blocks (display: block / flex / grid), from its inline
 * <style> rules and style attributes. Matches on the last part of each selector (tag and classes),
 * which over-matches a little; it is only used to decide where a space goes.
 */
type BlockRule = { tag: string | null; classes: string[] };
export function blockRules(rawHtml: string): BlockRule[] {
  const css = [...rawHtml.slice(0, 2_000_000).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const out: BlockRule[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/(^|[;\s])display\s*:\s*(block|flex|grid|list-item|table)\b/i.test(m[2])) continue;
    for (const sel of m[1].split(",")) {
      if (/::?(before|after|marker)/i.test(sel)) continue;
      const last = sel.trim().split(/[\s>+~]+/).pop() ?? "";
      const tag = last.match(/^[a-z][a-z0-9-]*/i)?.[0]?.toLowerCase() ?? null;
      const classes = [...last.matchAll(/\.([\w-]+)/g)].map((c) => c[1]);
      if (tag || classes.length) out.push({ tag, classes });
    }
    if (out.length > 5000) break;
  }
  return out;
}
function laidOutAsBlock(el: HTMLElement, rules: BlockRule[]): boolean {
  if (/display\s*:\s*(block|flex|grid)/i.test(el.getAttribute("style") ?? "")) return true;
  const tag = el.tagName.toLowerCase();
  return rules.some((r) => (!r.tag || r.tag === tag) && r.classes.every((c) => el.classList.contains(c)));
}

/**
 * Layout-separated siblings (<span>Design</span><span>from $1,500</span> in a
 * CSS grid) have no whitespace between them in the source, so text would run
 * together ("Designfrom"). Add a space between sibling elements whose texts
 * are both 2+ characters; single-character spans (letter animations) are left
 * alone. Text next to an element the CSS shows as a block ("Your site<small>unchanged</small>"
 * with small{display:block}) gets a space too; inline elements (a wordmark's
 * "Twin<span>page</span>") don't. Only whitespace is ever added.
 */
function separateSiblings(root: HTMLElement, rules: BlockRule[] = []) {
  const word2 = (s: string, end: boolean) => (end ? /\p{L}{2}$/u : /^\p{L}{2}/u).test(s);
  for (const el of root.querySelectorAll("*")) {
    const kids = el.childNodes;
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1];
      const b = kids[i];
      const ta = a.text;
      const tb = b.text;
      if (/\s$/.test(ta) || /^\s/.test(tb)) continue;
      if (a.nodeType === 1 && b.nodeType === 1) {
        if (ta.trim().length < 2 || tb.trim().length < 2) continue;
        (b as HTMLElement).insertAdjacentHTML("beforebegin", " ");
      } else if (a.nodeType === 3 && b.nodeType === 1) {
        if (word2(ta, true) && word2(tb, false) && laidOutAsBlock(b as HTMLElement, rules)) (b as HTMLElement).insertAdjacentHTML("beforebegin", " ");
      } else if (a.nodeType === 1 && b.nodeType === 3) {
        if (word2(ta, true) && word2(tb, false) && laidOutAsBlock(a as HTMLElement, rules)) (a as HTMLElement).insertAdjacentHTML("afterend", " ");
      }
    }
  }
}

/**
 * Animated headlines (Framer "split text" and similar) put every word in its own
 * block, so a sentence becomes one paragraph per word. Join runs of 4+ sibling
 * blocks that each hold a single word (or two) into one paragraph. Only spaces
 * are added; the words and their order are unchanged.
 */
const WORD_BLOCK_EXCLUDE = "a,img,h1,h2,h3,h4,h5,h6,li,table,pre,code,blockquote";
function isWordBlock(el: HTMLElement): boolean {
  const t = el.text.replace(/\s+/g, " ").trim();
  if (!t || t.length > 24) return false;
  if (t.split(" ").length > 2) return false;
  if (el.querySelector(WORD_BLOCK_EXCLUDE)) return false;
  return /^(div|p|span|section)$/i.test(el.tagName);
}
function collapseWordRuns(root: HTMLElement) {
  for (const parent of root.querySelectorAll("*")) {
    const kids = parent.childNodes.filter((n): n is HTMLElement => n.nodeType === 1);
    let i = 0;
    while (i < kids.length) {
      let j = i;
      while (j < kids.length && isWordBlock(kids[j])) j++;
      const run = kids.slice(i, j);
      const singles = run.filter((k) => !/\s/.test(k.text.trim())).length;
      if (run.length >= 4 && singles / run.length >= 0.75) {
        const sentence = run.map((k) => k.text.replace(/\s+/g, " ").trim()).join(" ");
        const p = parse("<p></p>").firstChild as HTMLElement;
        p.set_content(sentence.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
        run[0].replaceWith(p);
        for (const k of run.slice(1)) k.remove();
      }
      i = Math.max(j, i + 1);
    }
  }
}

function removeBoilerplate(region: HTMLElement) {
  for (const el of region.querySelectorAll(BOILERPLATE)) el.remove();
  for (const el of region.querySelectorAll("[style]")) {
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(el.getAttribute("style") ?? "")) el.remove();
  }
  // Page header/footer, but keep an article's own header/footer (title, byline).
  for (const el of region.querySelectorAll("header, footer")) {
    if (!el.closest("article")) el.remove();
  }
}

/** Metadata only (title, description, ...): one native streaming pass, no DOM. */
export async function readMeta(rawHtml: string): Promise<PageMeta> {
  return (await streamingPass(rawHtml)).meta;
}

/** `css`: the page's linked stylesheets, if fetched (where its layout separates words). */
export async function extract(rawHtml: string, pageUrl: URL, css = ""): Promise<Extracted> {
  const { html, meta } = await streamingPass(rawHtml);
  const doc = parse(html, { comment: false, blockTextElements: { pre: true } });
  let base = pageUrl;
  if (meta.base) { try { base = new URL(meta.base, pageUrl); } catch { /* keep pageUrl */ } }
  if (meta.canonical) { try { meta.canonical = new URL(meta.canonical, base).toString(); } catch { meta.canonical = undefined; } }

  dedupeFramerVariants(doc);

  let region: Extracted["region"] = "body";
  let root: HTMLElement | null = doc.querySelector("main");
  if (root) region = "main";
  else if ((root = doc.querySelector("article"))) region = "article";
  else if ((root = doc.querySelector("[role=main]"))) region = "role-main";
  else root = doc.querySelector("body") ?? doc;
  root.querySelectorAll("head").forEach((h) => h.remove());

  removeBoilerplate(root);
  unwrapBlockLinks(root);
  collapseWordRuns(root);
  separateSiblings(root, blockRules(css ? `${rawHtml}<style>${css}</style>` : rawHtml));
  absolutize(root, base);

  const textLength = root.text.replace(/\s+/g, " ").trim().length;
  return { html: root.innerHTML, textLength, meta, region };
}
