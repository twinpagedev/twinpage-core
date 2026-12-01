// SPDX-License-Identifier: MIT
/**
 * Hit logging to D1 (§6.4). Always called through ctx.waitUntil so it never
 * delays a response, and every failure is swallowed.
 *
 * Privacy: no IP addresses, no user agents beyond the matched bot name, no
 * query strings (they can carry emails or tokens), no cookies.
 */
import { RENDER_HEADER } from "./prerender";
import { aiReferrer } from "./referrals";
import type { Classification } from "./classify";
import type { Config, Env } from "./env";
import { clientIp, verifyBot } from "./verify";

export type ServedKind = "twin" | "html" | "passthrough" | "llms";

export const RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

export interface HitInput {
  request: Request;
  cls: Classification;
  response: Response;
  served: ServedKind;
  tokens?: number;
  bytes?: number;
  now?: number;
}

const ASSET_PATH = /\.(ico|png|jpe?g|gif|webp|avif|svg|css|js|mjs|map|json|woff2?|ttf|otf|eot|mp4|webm|mp3|wav|pdf|zip|xml)$/i;

// Vulnerability scanners probing for secrets/config, often with a spoofed AI-bot user agent.
// Real AI crawlers read pages; these would pollute the stats. (/.well-known/ is kept.)
export const PROBE_PATH = /(^|\/)\.(?!well-known\/)[^/]+|\.(env|ya?ml|py|php\d?|sql|bak|old|ini|cfg|conf|config|log|sh|toml|lock|swp|sqlite3?|db)$|\/(wp-admin|wp-login|wp-includes|xmlrpc|phpmyadmin|cgi-bin)\b/i;

/** Only page-like responses are worth a row (skip bots fetching CSS, JS, images). */
function pageLike(res: Response, served: ServedKind, path = ""): boolean {
  if (served === "twin" || served === "llms") return true;
  if (ASSET_PATH.test(path)) return false;
  const ct = res.headers.get("content-type") ?? "";
  return /text\/html|application\/xhtml|text\/markdown|text\/plain/i.test(ct) || (res.status >= 300 && res.status < 400);
}

export function shouldLog(input: HitInput, cfg: Config): "hit" | "human" | "ai-visit" | false {
  const path = new URL(input.request.url).pathname;
  if (PROBE_PATH.test(path)) return false;
  // our own pre-render browser loading the page: not a visit
  if (input.request.headers.has(RENDER_HEADER)) return false;
  // the AI-readiness grader checking this site: not a visit
  if (input.request.headers.has("x-twinpage-grader") || /TwinpageGrader\//.test(input.request.headers.get("user-agent") ?? "")) return false;
  // a person arriving from an AI answer: always counted (daily totals only)
  if (input.cls.kind === "human" && input.request.method === "GET" && input.response.status === 200 && pageLike(input.response, input.served, path) && aiReferrer(input.request)) return "ai-visit";
  if (input.cls.kind === "human") return cfg.logHumans && pageLike(input.response, input.served, path) && input.response.status === 200 ? "human" : false;
  return pageLike(input.response, input.served, path) ? "hit" : false;
}

export async function logHit(env: Env, cfg: Config, input: HitInput): Promise<void> {
  const db = env.DB;
  if (!db) return;
  const what = shouldLog(input, cfg);
  if (!what) return;
  const now = input.now ?? Date.now();
  try {
    if (what === "ai-visit") {
      const day = new Date(now).toISOString().slice(0, 10);
      const path = new URL(input.request.url).pathname.slice(0, 512);
      await db.prepare(`INSERT INTO ai_visits (site, day, source, path, n) VALUES (?1, ?2, ?3, ?4, 1)
        ON CONFLICT(site, day, source, path) DO UPDATE SET n = n + 1`).bind(env.SITE ?? "", day, aiReferrer(input.request), path).run();
      if (!cfg.logHumans) return;
    }
    if (what === "human" || what === "ai-visit") {
      const day = new Date(now).toISOString().slice(0, 10);
      await db.prepare("INSERT INTO human_daily (day, hits) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET hits = hits + 1").bind(day).run();
      return;
    }
    const { cls, request, response } = input;
    const bot = cls.bot ?? (cls.crawler ? { name: cls.crawler.name, vendor: cls.crawler.vendor, category: null } : undefined);
    const lenHeader = Number(response.headers.get("content-length"));
    const bytes = input.bytes ?? (Number.isFinite(lenHeader) && lenHeader > 0 ? lenHeader : null);
    const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? null;
    // does the claimed bot come from its company's published IP list? (IP compared, never stored)
    const verified = bot?.name ? await verifyBot(bot.name, clientIp(request, env)).catch(() => null) : null;
    await db
      .prepare(env.SITE
        ? "INSERT INTO hits (ts, kind, bot, vendor, category, path, status, served, bytes, tokens, country, verified, site) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)"
        : "INSERT INTO hits (ts, kind, bot, vendor, category, path, status, served, bytes, tokens, country, verified) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)")
      .bind(
        now,
        cls.kind,
        bot?.name ?? null,
        bot?.vendor ?? null,
        (bot && "category" in bot ? bot.category : null) ?? null,
        new URL(request.url).pathname.slice(0, 512),
        response.status,
        input.served,
        bytes,
        input.tokens ?? null,
        country,
        verified,
        ...(env.SITE ? [env.SITE] : []),
      )
      .run();
  } catch (err) {
    console.error("twinpage: log failed", err);
  }
}

/** Daily cron: drop rows older than RETENTION_DAYS. */
export async function sweep(env: Env, now = Date.now()): Promise<{ hits: number; humanDays: number }> {
  if (!env.DB) return { hits: 0, humanDays: 0 };
  const cutoff = now - RETENTION_DAYS * DAY_MS;
  const a = await env.DB.prepare("DELETE FROM hits WHERE ts < ?1").bind(cutoff).run();
  const b = await env.DB.prepare("DELETE FROM human_daily WHERE day < ?1").bind(new Date(cutoff).toISOString().slice(0, 10)).run();
  await env.DB.prepare("DELETE FROM agent_leads WHERE ts < ?1").bind(cutoff).run().catch(() => {});
  await env.DB.prepare("DELETE FROM ai_visits WHERE day < ?1").bind(new Date(cutoff).toISOString().slice(0, 10)).run().catch(() => {});
  // visibility results are kept twice as long, for trends (table exists from migration 0003)
  await env.DB.prepare("DELETE FROM vis_results WHERE ts < ?1").bind(now - 2 * RETENTION_DAYS * DAY_MS).run().catch(() => {});
  return { hits: a.meta.changes ?? 0, humanDays: b.meta.changes ?? 0 };
}
