// SPDX-License-Identifier: MIT
/**
 * AI bot controls:
 * - robots.txt: the site's own file, plus a Content-Signal line (how AI may use
 *   the content) and Disallow groups for bots the owner blocked.
 * - enforcement: blocked AI bots get 403 (robots.txt alone is advisory).
 * Search engines (Googlebot, Bingbot, ...) are never affected.
 */
import { AI_BOTS } from "./bots";
import type { Classification } from "./classify";
import type { Config, Env } from "./env";
import { fetchOriginPath, isHtml } from "./origin";

const KNOWN = new Map(AI_BOTS.map((b) => [b.name.toLowerCase(), b.name]));

/** Blocked AI bot names (canonical spelling), from BLOCK_BOTS. Unknown names are ignored. */
export function blockedBots(env: Env): string[] {
  return [...new Set((env.BLOCK_BOTS ?? "").split(",").map((s) => KNOWN.get(s.trim().toLowerCase())).filter((x): x is string => !!x))];
}

export function isBlocked(cls: Classification, env: Env): boolean {
  if (cls.kind !== "ai-bot" && cls.kind !== "md-request") return false;
  const name = cls.bot?.name;
  return !!name && blockedBots(env).includes(name);
}

export function blockedResponse(): Response {
  return new Response("This site's owner doesn't allow this crawler.\n", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "x-twinpage": "blocked", "cache-control": "no-store" } });
}

/** RSL licensing file (rslstandard.org, v1.0), mirroring the Content Signals choice. RSL="false" turns it off. */
export const RSL_PATH = "/.well-known/rsl-license.xml";
export function rslOn(env: Env): boolean {
  return (env.RSL ?? "true").trim().toLowerCase() !== "false";
}
export function rslXml(train: "yes" | "no"): string {
  const permits = train === "yes" ? "search ai-index ai-input ai-train" : "search ai-index ai-input";
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsl xmlns="https://rslstandard.org/rsl">
  <content url="/">
    <license>
      <permits type="usage">${permits}</permits>${train === "yes" ? "" : `
      <prohibits type="usage">ai-train</prohibits>`}
    </license>
  </content>
</rsl>
`;
}

export function signalsOn(env: Env): boolean {
  return (env.ROBOTS_SIGNALS ?? "true").trim().toLowerCase() !== "false";
}

/** Add our lines to a robots.txt body. Pure, for tests. */
export function augmentRobots(original: string, opts: { signal?: string; blocked: string[]; sitemap?: string; license?: string }): string {
  let text = original.replace(/\r\n/g, "\n");
  if (opts.license && !/^\s*license\s*:/im.test(text)) text = `License: ${opts.license}\n${text}`;
  if (opts.signal && !/^\s*content-signal\s*:/im.test(text)) {
    const line = `Content-Signal: ${opts.signal}`;
    const lines = text.split("\n");
    // put it in the "User-agent: *" group, right after its User-agent line(s)
    const i = lines.findIndex((l) => /^\s*user-agent\s*:\s*\*\s*(#.*)?$/i.test(l));
    if (i >= 0) {
      let j = i + 1;
      while (j < lines.length && /^\s*user-agent\s*:/i.test(lines[j])) j++;
      lines.splice(j, 0, line);
      text = lines.join("\n");
    } else {
      text = `User-agent: *\n${line}\nAllow: /\n\n${text}`;
    }
  }
  if (opts.blocked.length) {
    text = `${text.replace(/\s*$/, "")}\n\n# AI crawlers blocked by the site owner (Twinpage)\n${opts.blocked.map((b) => `User-agent: ${b}\nDisallow: /`).join("\n\n")}\n`;
  }
  if (opts.sitemap && !/^\s*sitemap\s*:/im.test(text)) text = `${text.replace(/\s*$/, "")}\n\nSitemap: ${opts.sitemap}\n`;
  return text.replace(/^\n+/, "");
}

/** Serve /robots.txt. Returns null (= pass through untouched) when there's nothing to add. */
export async function serveRobots(request: Request, cfg: Config, env: Env): Promise<Response | null> {
  const blocked = blockedBots(env);
  const signal = signalsOn(env) ? `search=yes, ai-input=yes, ai-train=${cfg.contentSignalTrain}` : undefined;
  const license = rslOn(env) ? `${new URL(request.url).origin}${RSL_PATH}` : undefined;
  if (!signal && !blocked.length && !license) return null;
  const publicUrl = new URL(request.url);
  const res = await fetchOriginPath(publicUrl, "/robots.txt", cfg, "text/plain,*/*;q=0.5");
  let original = "";
  let sitemap: string | undefined;
  if (res.status === 200 && !isHtml(res)) original = await res.text();
  else {
    await res.body?.cancel();
    if (res.status >= 500) return null; // origin trouble: don't invent a robots.txt
    sitemap = `${publicUrl.origin}/sitemap.xml`;
  }
  const body = augmentRobots(original, { signal, blocked, sitemap, license });
  return new Response(request.method === "HEAD" ? null : body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600", "x-twinpage": "robots" },
  });
}
