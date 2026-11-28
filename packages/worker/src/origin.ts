// SPDX-License-Identifier: MIT
import type { Config } from "./env";

/** Hop-by-hop headers (RFC 9110 §7.6.1) never forwarded to the origin. */
const HOP_BY_HOP = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade"];

export const TWIN_FETCH_UA = "Mozilla/5.0 (compatible; Twinpage/0.1; +https://twinpage.dev)";

/** Map a public URL to the URL we actually fetch (identity in route mode). */
export function originUrlFor(publicUrl: URL, cfg: Config): URL {
  const u = new URL(publicUrl.toString());
  if (cfg.originMode === "proxy" && cfg.originUrl) {
    u.protocol = cfg.originUrl.protocol;
    u.host = cfg.originUrl.host;
  }
  return u;
}

function cleanHeaders(h: Headers): Headers {
  const out = new Headers(h);
  for (const k of HOP_BY_HOP) out.delete(k);
  out.delete("host");
  return out;
}

/**
 * Forward the visitor's request unchanged (human / search-engine path).
 * route mode: fetch(request) goes to the origin behind the route.
 * proxy mode: reverse-proxy to ORIGIN_URL, redirects not followed so the
 * browser sees them, and Location headers on the origin host rewritten back.
 */
export async function passthrough(request: Request, cfg: Config): Promise<Response> {
  if (cfg.originMode === "route") return fetch(request);
  const publicUrl = new URL(request.url);
  const target = originUrlFor(publicUrl, cfg);
  const headers = cleanHeaders(request.headers);
  headers.set("x-forwarded-host", publicUrl.host);
  headers.set("x-forwarded-proto", publicUrl.protocol.replace(":", ""));
  const res = await cfg.originFetch(target.toString(), {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
  });
  return rewriteLocation(res, publicUrl, cfg);
}

/** In proxy mode, rewrite Location: https://site.framer.website/x -> https://example.com/x */
export function rewriteLocation(res: Response, publicUrl: URL, cfg: Config, mapPath?: (p: string) => string): Response {
  const loc = res.headers.get("location");
  if (!loc) return res;
  let abs: URL;
  try {
    abs = new URL(loc, originUrlFor(publicUrl, cfg));
  } catch {
    return res;
  }
  const originHost = originUrlFor(publicUrl, cfg).host;
  if (abs.host !== originHost && abs.host !== publicUrl.host) return res;
  abs.protocol = publicUrl.protocol;
  abs.host = publicUrl.host;
  if (mapPath) abs.pathname = mapPath(abs.pathname);
  const out = new Response(res.body, res);
  out.headers.set("location", abs.toString());
  return out;
}

/**
 * Fetch the human HTML of `path` for building a twin. Cookies and auth are
 * dropped so personalised pages never end up in the shared twin cache.
 */
export async function fetchOriginHtml(publicUrl: URL, path: string, cfg: Config): Promise<Response> {
  const u = new URL(publicUrl.toString());
  u.pathname = path;
  const target = originUrlFor(u, cfg);
  return cfg.originFetch(target.toString(), {
    method: "GET",
    headers: {
      accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      "user-agent": TWIN_FETCH_UA,
      ...(cfg.originMode === "proxy" ? { "x-forwarded-host": publicUrl.host } : {}),
    },
    redirect: "manual",
  });
}

/** GET any origin path (sitemap.xml, robots.txt, llms.txt) without visitor headers. */
export async function fetchOriginPath(publicUrl: URL, path: string, cfg: Config, accept = "*/*"): Promise<Response> {
  const u = new URL(path, publicUrl.origin);
  const target = originUrlFor(u, cfg);
  return cfg.originFetch(target.toString(), {
    method: "GET",
    headers: { accept, "user-agent": TWIN_FETCH_UA, ...(cfg.originMode === "proxy" ? { "x-forwarded-host": publicUrl.host } : {}) },
    redirect: "follow",
  });
}

export function isHtml(res: Response): boolean {
  const ct = res.headers.get("content-type") ?? "";
  return /text\/html|application\/xhtml\+xml/i.test(ct);
}
