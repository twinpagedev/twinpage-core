// SPDX-License-Identifier: AGPL-3.0-only
/** JSON API behind /_twinpage/api/* (§6.5). All queries are read-only. */
import type { Config, Env } from "../env";
import { fetchOriginHtml, isHtml } from "../origin";
import { originOwn, sitemapPaths } from "../llms";
import { serveTwin } from "../twin";
import type { Classification } from "../classify";

export const DAY = 86_400_000;
// AI traffic. Anonymous probes for coding-agent files (/AGENTS.md, /CLAUDE.md…) are scanners that
// hit every new HTTPS hostname, not AI reading the site, so they don't count as visits.
export const AI = "(kind = 'ai-bot' OR (kind = 'md-request' AND NOT (bot IS NULL AND path IN ('/AGENTS.md','/CLAUDE.md','/README.md','/GEMINI.md','/CURSOR.md','/.cursorrules'))))";
export const CATEGORIES = ["on-demand", "search", "training", "other"] as const;

export function parseRange(v: string | null | undefined): { days: number; label: string } {
  const m = (v ?? "30d").match(/^(\d{1,3})d$/);
  const days = m ? Math.min(Math.max(Number(m[1]), 1), 90) : 30;
  return { days, label: `${days}d` };
}

function db(env: Env): D1Database {
  if (!env.DB) throw new ApiError(503, "D1 binding DB is not configured");
  return env.DB;
}

// Hosted mode: every query is scoped to env.SITE. The SQL comment marker
// "/ *site* /" (without spaces) becomes `AND site = ?N` (N = next parameter)
// and the site is bound, never interpolated. Self-host (no SITE): it is removed.
export function scoped(env: Env, sql: string, args: unknown[]): [string, unknown[]] {
  if (!env.SITE) return [sql.replaceAll("/*site*/", ""), args];
  const n = args.length + 1;
  return [sql.replaceAll("/*site*/", `AND site = ?${n}`), [...args, env.SITE]];
}
function q(env: Env, d: D1Database, sql: string, ...args: unknown[]) {
  const [text, params] = scoped(env, sql, args);
  return d.prepare(text).bind(...params);
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** "/a.md" and "/a" are the same page; "/docs/index.md" is "/docs/". */
const PAGE_PATH = `CASE WHEN path LIKE '%/index.md' THEN substr(path, 1, length(path) - 8)
  WHEN path LIKE '%.md' THEN substr(path, 1, length(path) - 3) ELSE path END`;

export async function summary(env: Env, days: number, now = Date.now()) {
  const since = now - days * DAY;
  const prevSince = since - days * DAY;
  const sql = `SELECT COUNT(*) AS visits, COALESCE(SUM(served = 'twin'), 0) AS twins, COALESCE(SUM(tokens), 0) AS tokens,
             COUNT(DISTINCT bot) AS bots, COUNT(DISTINCT ${PAGE_PATH}) AS pages FROM hits WHERE ${AI} AND ts >= ?1 AND ts < ?2 /*site*/`;
  const d = db(env);
  const [cur, prev, search, last] = await Promise.all([
    q(env, d, sql, since, now + 1).first<Record<string, number>>(),
    q(env, d, sql, prevSince, since).first<Record<string, number>>(),
    q(env, d, "SELECT COUNT(*) AS n FROM hits WHERE kind = 'search-engine' AND ts >= ?1 /*site*/", since).first<{ n: number }>(),
    q(env, d, `SELECT ts, bot, path FROM hits WHERE ${AI} /*site*/ ORDER BY ts DESC LIMIT 1`).first<{ ts: number; bot: string | null; path: string }>(),
  ]);
  const visits = cur?.visits ?? 0;
  const before = prev?.visits ?? 0;
  return {
    range: `${days}d`,
    visits,
    previous: before,
    change: before ? (visits - before) / before : null,
    twins: cur?.twins ?? 0,
    tokens: cur?.tokens ?? 0,
    bots: cur?.bots ?? 0,
    pages: cur?.pages ?? 0,
    searchEngineVisits: search?.n ?? 0,
    lastSeen: last ?? null,
  };
}

export async function bots(env: Env, days: number, now = Date.now()) {
  const { results } = await q(env, db(env), `SELECT bot, vendor, category, kind, COUNT(*) AS visits, MAX(ts) AS last,
              SUM(CASE WHEN verified = 1 THEN 1 ELSE 0 END) AS verified, SUM(CASE WHEN verified = 0 THEN 1 ELSE 0 END) AS unverified FROM hits
              WHERE ${AI} AND ts >= ?1 /*site*/ GROUP BY bot ORDER BY visits DESC, last DESC LIMIT 50`, now - days * DAY)
    .all<{ bot: string | null; vendor: string | null; category: string | null; kind: string; visits: number; last: number; verified: number; unverified: number }>();
  return results.map((r) => ({ ...r, bot: r.bot ?? "Tools reading .md pages", vendor: r.vendor ?? "Unknown tool", category: r.category ?? "other" }));
}

/** Files bots fetch that aren't pages people care about (robots.txt, agent instruction files, sitemaps…). */
export const NOISE_PATH = /^\/(robots\.txt|sitemap[^/]*\.xml|favicon\.ico|\.well-known\/.*|ads\.txt|security\.txt|humans\.txt|(AGENTS|CLAUDE|README|GEMINI|CURSOR)(\.md)?|\.github\/.*|\.cursor\/.*)$/i;

export async function pages(env: Env, days: number, now = Date.now()) {
  const { results } = await q(env, db(env), `SELECT ${PAGE_PATH} AS path, COUNT(*) AS visits, COUNT(DISTINCT bot) AS bots, COALESCE(SUM(tokens), 0) AS tokens, MAX(ts) AS last
              FROM hits WHERE ${AI} AND ts >= ?1 /*site*/ GROUP BY 1 ORDER BY visits DESC, last DESC LIMIT 25`, now - days * DAY)
    .all<{ path: string; visits: number; bots: number; tokens: number; last: number }>();
  return results.filter((r) => !NOISE_PATH.test(r.path));
}

export async function daily(env: Env, days: number, now = Date.now()) {
  const today = Math.floor(now / DAY);
  const first = today - days + 1;
  const { results } = await q(env, db(env), `SELECT CAST(ts / ${DAY} AS INTEGER) AS d, COALESCE(category, 'other') AS c, COUNT(*) AS n
              FROM hits WHERE ${AI} AND ts >= ?1 /*site*/ GROUP BY d, c`, first * DAY)
    .all<{ d: number; c: string; n: number }>();
  const out = [];
  for (let d = first; d <= today; d++) {
    const row: Record<string, number | string> = { date: new Date(d * DAY).toISOString().slice(0, 10) };
    for (const c of CATEGORIES) row[c] = 0;
    for (const r of results) {
      if (r.d !== d) continue;
      const k = (CATEGORIES as readonly string[]).includes(r.c) ? r.c : "other";
      row[k] = (row[k] as number) + r.n;
    }
    out.push(row);
  }
  return out;
}

export async function preview(request: Request, rawPath: string | null, cfg: Config, env: Env, ctx: ExecutionContext) {
  if (!rawPath || !rawPath.startsWith("/") || rawPath.startsWith("//") || rawPath.startsWith("/_twinpage")) {
    throw new ApiError(400, "path must start with / (and not /_twinpage)");
  }
  const base = new URL(request.url);
  const target = new URL(rawPath, base.origin);
  const req = new Request(target.toString(), { headers: { accept: "text/markdown" } });
  const cls: Classification = { kind: "md-request", sourcePath: target.pathname, mdPath: false };
  const out = await serveTwin(req, cls, cfg, env, ctx, { bypassCache: true });
  if (!out) return { path: rawPath, url: target.toString(), status: 404, served: "passthrough", markdown: null };
  const isTwin = out.served === "twin";
  const markdown = isTwin ? await out.response.text() : null;
  if (!isTwin) await out.response.body?.cancel();
  return {
    path: target.pathname + target.search,
    url: target.toString(),
    status: out.response.status,
    served: out.served,
    reason: out.reason ?? null,
    location: out.response.headers.get("location"),
    markdown,
    tokens: out.tokens ?? null,
    bytes: out.bytes ?? null,
    sourceBytes: out.sourceBytes ?? null,
    sourceTokens: out.sourceBytes ? Math.ceil(out.sourceBytes / 4) : null,
  };
}

export async function setup(request: Request, cfg: Config, env: Env) {
  const publicUrl = new URL(request.url);
  const check = async <T>(fn: () => Promise<T>): Promise<T | { error: string }> => {
    try { return await fn(); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  };
  const [origin, sitemap, llms, store, last] = await Promise.all([
    check(async () => {
      const res = await fetchOriginHtml(publicUrl, "/", cfg);
      await res.body?.cancel();
      return { ok: res.status < 400, status: res.status, html: isHtml(res) };
    }),
    check(async () => {
      const s = await sitemapPaths(publicUrl, cfg);
      return { ok: s.found, urls: s.paths.length };
    }),
    check(async () => {
      const own = await originOwn(publicUrl, "/llms.txt", cfg);
      await own?.body?.cancel();
      return { ok: true, source: own ? "origin" : "twinpage" };
    }),
    check(async () => {
      const r = await q(env, db(env), "SELECT COUNT(*) AS n FROM hits WHERE 1 = 1 /*site*/").first<{ n: number }>();
      return { ok: true, rows: r?.n ?? 0 };
    }),
    check(async () => (await q(env, db(env), `SELECT ts, bot, path FROM hits WHERE ${AI} /*site*/ ORDER BY ts DESC LIMIT 1`).first()) ?? null),
  ]);
  return {
    host: publicUrl.host,
    mode: cfg.originMode,
    originHost: cfg.originUrl?.host ?? null,
    serveTo: [...cfg.serveTo],
    contentSignal: `ai-train=${cfg.contentSignalTrain}, search=yes, ai-input=yes`,
    worker: { ok: true },
    origin,
    sitemap,
    llms,
    database: store,
    lastBot: last,
  };
}

/**
 * Opt-in public numbers (PUBLIC_STATS=true), e.g. for a site to show its own
 * live counter. Aggregates only: no paths, no per-hit timestamps.
 */
export async function publicStats(env: Env, now = Date.now()) {
  const since = now - 30 * DAY;
  const d = db(env);
  const [tot, top] = await Promise.all([
    q(env, d, `SELECT COUNT(*) AS visits, COALESCE(SUM(served = 'twin'), 0) AS twins, COALESCE(SUM(tokens), 0) AS tokens,
               COUNT(DISTINCT bot) AS bots, MIN(ts) AS first FROM hits WHERE ${AI} AND ts >= ?1 /*site*/`, since).first<Record<string, number | null>>(),
    q(env, d, `SELECT bot, COUNT(*) AS visits FROM hits WHERE ${AI} AND bot IS NOT NULL AND ts >= ?1 /*site*/ GROUP BY bot ORDER BY visits DESC LIMIT 5`, since).all<{ bot: string; visits: number }>(),
  ]);
  return {
    range: "30d",
    visits: tot?.visits ?? 0,
    twins: tot?.twins ?? 0,
    tokens: tot?.tokens ?? 0,
    bots: tot?.bots ?? 0,
    topBots: top.results,
    since: tot?.first ? new Date(tot.first).toISOString().slice(0, 10) : null,
  };
}

/** People who arrived from an AI answer: totals per assistant, per landing page, per day. */
export async function aiVisits(env: Env, days: number, now = Date.now()) {
  const d = db(env);
  const since = new Date(now - (days - 1) * DAY).toISOString().slice(0, 10);
  const site = env.SITE ?? "";
  const [bySource, byPage, byDay] = await Promise.all([
    d.prepare("SELECT source, SUM(n) AS visits FROM ai_visits WHERE site = ?1 AND day >= ?2 GROUP BY source ORDER BY visits DESC").bind(site, since).all<{ source: string; visits: number }>(),
    d.prepare("SELECT path, SUM(n) AS visits, GROUP_CONCAT(DISTINCT source) AS sources FROM ai_visits WHERE site = ?1 AND day >= ?2 GROUP BY path ORDER BY visits DESC LIMIT 25").bind(site, since).all<{ path: string; visits: number; sources: string }>(),
    d.prepare("SELECT day, SUM(n) AS visits FROM ai_visits WHERE site = ?1 AND day >= ?2 GROUP BY day ORDER BY day").bind(site, since).all<{ day: string; visits: number }>(),
  ]);
  const total = bySource.results.reduce((a, r) => a + r.visits, 0);
  return { range: `${days}d`, total, bySource: bySource.results, byPage: byPage.results.map((r) => ({ ...r, sources: (r.sources ?? "").split(",").filter(Boolean) })), byDay: byDay.results };
}

const normPath = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p) || "/";

/**
 * The loop for each page: AI bots read it → AI answers cite it → people arrive from AI.
 * Citations come from the latest visibility answers (one per question × engine).
 */
export async function pageLoop(env: Env, days: number, domain: string, now = Date.now()) {
  const d = db(env);
  const since = now - days * DAY;
  const sinceDay = new Date(now - (days - 1) * DAY).toISOString().slice(0, 10);
  const [reads, visits, latest] = await Promise.all([
    q(env, d, `SELECT ${PAGE_PATH} AS path, COUNT(*) AS n, COUNT(DISTINCT bot) AS bots FROM hits WHERE ${AI} AND ts >= ?1 /*site*/ GROUP BY 1`, since).all<{ path: string; n: number; bots: number }>(),
    d.prepare("SELECT path, SUM(n) AS n FROM ai_visits WHERE site = ?1 AND day >= ?2 GROUP BY path").bind(env.SITE ?? "", sinceDay).all<{ path: string; n: number }>(),
    d.prepare(`SELECT r.engine, r.sources FROM vis_results r
        JOIN (SELECT prompt_id, engine, MAX(ts) AS ts FROM vis_results WHERE site IS ?1 AND error IS NULL GROUP BY prompt_id, engine) l
          ON l.prompt_id = r.prompt_id AND l.engine = r.engine AND l.ts = r.ts
        JOIN vis_prompts p ON p.id = r.prompt_id AND p.active = 1
        WHERE r.site IS ?1`).bind(env.SITE ?? null).all<{ engine: string; sources: string | null }>().catch(() => ({ results: [] as Array<{ engine: string; sources: string | null }> })),
  ]);
  const site = domain.toLowerCase().replace(/^www\./, "");
  const rows = new Map<string, { path: string; botReads: number; bots: number; cited: number; citedBy: string[]; aiVisits: number }>();
  const row = (p: string) => {
    const k = normPath(p);
    let r = rows.get(k);
    if (!r) rows.set(k, (r = { path: k, botReads: 0, bots: 0, cited: 0, citedBy: [], aiVisits: 0 }));
    return r;
  };
  for (const r of reads.results) { const x = row(r.path); x.botReads += r.n; x.bots = Math.max(x.bots, r.bots); }
  for (const r of visits.results) row(r.path).aiVisits += r.n;
  for (const r of latest.results) {
    const seen = new Set<string>();
    for (const u of JSON.parse(r.sources ?? "[]") as string[]) {
      let url: URL;
      try { url = new URL(u); } catch { continue; }
      const h = url.hostname.toLowerCase().replace(/^www\./, "");
      if (!site || (h !== site && !h.endsWith(`.${site}`))) continue;
      const p = normPath(url.pathname);
      if (seen.has(p)) continue;
      seen.add(p);
      const x = row(p);
      x.cited++;
      if (!x.citedBy.includes(r.engine)) x.citedBy.push(r.engine);
    }
  }
  return [...rows.values()]
    .filter((r) => !NOISE_PATH.test(r.path))
    .sort((a, b) => b.aiVisits - a.aiVisits || b.cited - a.cited || b.botReads - a.botReads)
    .slice(0, 30);
}
