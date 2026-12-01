// SPDX-License-Identifier: MIT
import { AI_BOTS, SEARCH_CRAWLERS, type BotCategory, type BotInfo, type SearchCrawler } from "./bots";

export type Kind = "ai-bot" | "md-request" | "search-engine" | "human";

export interface Classification {
  kind: Kind;
  /** known AI bot (set for ai-bot, and for md-request when the UA is a known bot) */
  bot?: BotInfo;
  crawler?: SearchCrawler;
  /** path the twin is built from (".md" stripped). Equals the request path otherwise. */
  sourcePath: string;
  /** true when the request path ended in .md */
  mdPath: boolean;
}

export function matchAiBot(ua: string): BotInfo | undefined {
  const u = ua.toLowerCase();
  return AI_BOTS.find((b) => u.includes(b.pattern));
}

export function matchSearchCrawler(ua: string): SearchCrawler | undefined {
  const u = ua.toLowerCase();
  return SEARCH_CRAWLERS.find((b) => u.includes(b.pattern));
}

/** "/about.md" -> "/about", "/index.md" -> "/", "/docs/index.md" -> "/docs/" */
export function stripMd(path: string): string {
  if (path.endsWith("/index.md")) return path.slice(0, -"index.md".length);
  return path.slice(0, -".md".length) || "/";
}

/** "/" -> "/index.md", "/docs/" -> "/docs/index.md", "/about" -> "/about.md" */
export function twinPath(path: string): string {
  if (path.endsWith("/")) return path + "index.md";
  return path + ".md";
}

/** True when the Accept header prefers text/markdown at least as much as text/html. */
export function acceptsMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  let md = -1;
  let html = -1;
  for (const part of accept.split(",")) {
    const [type, ...params] = part.trim().toLowerCase().split(";");
    let q = 1;
    for (const p of params) {
      const [k, v] = p.trim().split("=");
      if (k === "q" && v !== undefined) q = Number(v) || 0;
    }
    if (type === "text/markdown" || type === "text/x-markdown") md = Math.max(md, q);
    if (type === "text/html") html = Math.max(html, q);
  }
  return md > 0 && md >= html;
}

/**
 * Order matters. Search crawlers are checked FIRST so
 * that Googlebot/Bingbot can never receive the twin, even via Accept or .md.
 */
export function classify(request: Request): Classification {
  const url = new URL(request.url);
  const ua = request.headers.get("user-agent") ?? "";
  const mdPath = url.pathname.toLowerCase().endsWith(".md");
  const sourcePath = mdPath ? stripMd(url.pathname) : url.pathname;

  const crawler = matchSearchCrawler(ua);
  if (crawler) return { kind: "search-engine", crawler, sourcePath: url.pathname, mdPath };

  const bot = matchAiBot(ua);
  if (acceptsMarkdown(request.headers.get("accept")) || mdPath) {
    return { kind: "md-request", bot, sourcePath, mdPath };
  }
  if (bot) return { kind: "ai-bot", bot, sourcePath, mdPath };
  return { kind: "human", sourcePath, mdPath };
}

export function parseServeTo(value: string | undefined): Set<BotCategory> {
  const all: BotCategory[] = ["on-demand", "search", "training"];
  if (value === undefined || value.trim() === "") return new Set(all);
  const out = new Set<BotCategory>();
  for (const v of value.split(",")) {
    const t = v.trim().toLowerCase();
    if ((all as string[]).includes(t)) out.add(t as BotCategory);
  }
  return out;
}

/** Should this request get the AI twin (before fetching / fidelity checks)? */
export function wantsTwin(c: Classification, serveTo: Set<BotCategory>, mode: "request" | "crawlers" = "request"): boolean {
  if (c.kind === "md-request") return true; // explicit ask for markdown (Accept header or a .md URL)
  if (c.kind === "ai-bot" && mode === "crawlers") return !!c.bot && serveTo.has(c.bot.category);
  return false;
}

/** Default mode: an AI crawler asking for a normal page may get a browser-rendered copy of a JavaScript-only page. */
export function wantsRendered(c: Classification, serveTo: Set<BotCategory>, mode: "request" | "crawlers" = "request"): boolean {
  return mode === "request" && c.kind === "ai-bot" && !!c.bot && serveTo.has(c.bot.category);
}
