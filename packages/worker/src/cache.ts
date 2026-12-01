// SPDX-License-Identifier: MIT
/**
 * Twin cache on the Cache API. The key is the public URL plus a marker
 * parameter (same zone, so it is valid in route and proxy mode). Entries live
 * CACHE_TTL seconds; the origin ETag/Last-Modified is stored alongside.
 */
const MARKER = "__twinpage";
const VERSION = "twin-v2";

export function cacheKey(publicUrl: URL, sourcePath: string, kind: string = VERSION): Request {
  const u = new URL(publicUrl.toString());
  u.pathname = sourcePath;
  // the query string is ignored: otherwise ?anything would skip the cache and force a rebuild
  u.search = "";
  u.searchParams.set(MARKER, kind);
  return new Request(u.toString(), { method: "GET" });
}

function cache(): Cache | undefined {
  try {
    return (globalThis as unknown as { caches?: { default: Cache } }).caches?.default;
  } catch {
    return undefined;
  }
}

export async function getCached(key: Request): Promise<Response | undefined> {
  return (await cache()?.match(key)) ?? undefined;
}

export async function putCached(key: Request, res: Response): Promise<void> {
  await cache()?.put(key, res);
}
