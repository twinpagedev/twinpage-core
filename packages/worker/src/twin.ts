// SPDX-License-Identifier: MIT
import type { Classification } from "./classify";
import { twinPath } from "./classify";
import type { Config, Env } from "./env";
import { fetchOriginHtml, isHtml, rewriteLocation } from "./origin";
import { cacheKey, getCached, putCached } from "./cache";
import { extract } from "./transform/extract";
import { approxTokens, toMarkdown } from "./transform/markdown";
import { prerenderEnabled, renderHtml } from "./prerender";
import { buildFrontmatter, renderFrontmatter } from "./transform/frontmatter";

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
  reason?: "cache-hit" | "built" | "prerendered" | "redirect" | "non-200" | "non-html" | "too-large" | "spa-skip";
}

export interface BuiltTwin {
  markdown: string;
  tokens: number;
  title?: string;
  description?: string;
}

/** Fetch + convert one page. Returns null when the page should not get a twin. */
export async function buildTwinFromResponse(res: Response, pageUrl: URL, env: Env): Promise<{ twin: BuiltTwin; sourceBytes: number } | { skip: "spa-skip"; html: string }> {
  return buildTwinFromHtml(await res.text(), pageUrl, env, res.headers.get("last-modified"));
}

export async function buildTwinFromHtml(html: string, pageUrl: URL, env: Env, lastModified: string | null = null): Promise<{ twin: BuiltTwin; sourceBytes: number } | { skip: "spa-skip"; html: string }> {
  const sourceBytes = new TextEncoder().encode(html).length;
  const ex = await extract(html, pageUrl);
  if (ex.textLength < SPA_MIN_TEXT) return { skip: "spa-skip", html };
  const body = await toMarkdown(ex.html, env.AI);
  const fm = buildFrontmatter(ex.meta, pageUrl.toString(), lastModified);
  const markdown = `${renderFrontmatter(fm)}\n\n${body}\n`;
  return { twin: { markdown, tokens: approxTokens(markdown), title: fm.title, description: fm.description }, sourceBytes };
}

export function twinHeaders(cfg: Config, tokens: number): Headers {
  return new Headers({
    "content-type": "text/markdown; charset=utf-8",
    vary: "accept, user-agent",
    "x-markdown-tokens": String(tokens),
    "content-signal": `ai-train=${cfg.contentSignalTrain}, search=yes, ai-input=yes`,
    "cache-control": `public, max-age=${cfg.cacheTtl}`,
    "x-twinpage": "twin",
  });
}

/**
 * Serve the AI twin for `cls.sourcePath`. Returns null when the caller should
 * fall back to a plain passthrough of the ORIGINAL request (e.g. a real .md
 * file on the origin).
 */
export async function serveTwin(request: Request, cls: Classification, cfg: Config, env: Env, ctx: ExecutionContext, opts: { bypassCache?: boolean } = {}): Promise<TwinOutcome | null> {
  const publicUrl = new URL(request.url);
  const pageUrl = new URL(publicUrl.toString());
  pageUrl.pathname = cls.sourcePath;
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

  let result = await buildTwinFromResponse(res.clone(), pageUrl, env);
  let prerendered = false;
  if ("skip" in result && prerenderEnabled(env)) {
    // JavaScript-only page: render it in a browser and try again
    const rendered = await renderHtml(env, publicUrl.origin + cls.sourcePath + publicUrl.search);
    if (rendered) {
      const again = await buildTwinFromHtml(rendered, pageUrl, env, res.headers.get("last-modified"));
      if ("twin" in again) { result = again; prerendered = true; }
    }
  }
  if ("skip" in result) {
    const out = new Response(result.html, res);
    out.headers.delete("content-length");
    out.headers.set("x-twinpage", "spa-skip");
    return { response: out, served: "html", reason: "spa-skip" };
  }

  const { markdown, tokens } = result.twin;
  const headers = twinHeaders(cfg, tokens);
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
