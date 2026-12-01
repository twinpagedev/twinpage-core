// SPDX-License-Identifier: MIT
import { parseServeTo } from "./classify";
import type { BotCategory } from "./bots";

export interface Env {
  ORIGIN_MODE?: string;
  ORIGIN_URL?: string;
  SERVE_TO?: string;
  /** "request" (default) = the markdown twin only for clients that ask (Accept: text/markdown or a .md URL);
   *  "crawlers" = also serve it to the AI crawlers in SERVE_TO by user-agent. */
  TWIN_MODE?: string;
  CONTENT_SIGNAL_TRAIN?: string;
  LOG_HUMANS?: string;
  LLMS_FULL_MAX?: string;
  CACHE_TTL?: string;
  /** "true" exposes aggregate totals at /_twinpage/api/public (no paths, no times per hit) */
  PUBLIC_STATS?: string;
  DASHBOARD_TOKEN?: string;
  /** hosted mode: sha256 hex of the tenant's dashboard token (instead of DASHBOARD_TOKEN) */
  DASHBOARD_TOKEN_HASH?: string;
  /** hosted mode: the tenant hostname; scopes logs and dashboard queries */
  SITE?: string;
  /** hosted Agency plan: hide Twinpage branding in the dashboard */
  WHITE_LABEL?: string;
  // ---- AI visibility tracking (all optional; an engine runs only when its key is set)
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  PERPLEXITY_API_KEY?: string;
  /** optional extra engines (secrets): Grok via xAI, DeepSeek */
  XAI_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  XAI_MODEL?: string;
  DEEPSEEK_MODEL?: string;
  /** DataForSEO API login + password (secrets): one account for ChatGPT, Claude, Gemini, Perplexity */
  DATAFORSEO_LOGIN?: string;
  DATAFORSEO_PASSWORD?: string;
  /** optional per-engine DataForSEO models, e.g. "chatgpt=gpt-5.4,claude=claude-opus-5-5" */
  DATAFORSEO_MODELS?: string;
  /** Google AI Overviews market: DataForSEO location code (default 2840 = United States) and language (default "en") */
  VIS_LOCATION_CODE?: string;
  VIS_LANGUAGE?: string;
  ANTHROPIC_MODEL?: string;
  OPENAI_MODEL?: string;
  PERPLEXITY_MODEL?: string;
  /** comma list: claude,chatgpt,perplexity */
  VIS_ENGINES?: string;
  /** the site's domain for scheduled visibility checks on self-host (e.g. example.com) */
  VIS_DOMAIN?: string;
  /** extra brand names to look for, comma separated (the domain is always included) */
  VIS_BRAND?: string;
  /** days between automatic checks of the same question (default 7) */
  VIS_INTERVAL_DAYS?: string;
  /** max active questions per site (default 20) */
  VIS_MAX_PROMPTS?: string;
  /** hosted: questions shared across all of one owner's sites (Agency plan) */
  VIS_ACCOUNT_MAX?: string;
  VIS_ACCOUNT?: string;
  /** hosted: why visibility is off for this plan (shown in the dashboard) */
  VIS_OFF_REASON?: string;
  /** max engine calls per scheduled run (default 8) */
  VIS_RUN_BUDGET?: string;
  /** hours before a failed AI check is retried (default 24) */
  VIS_RETRY_HOURS?: string;
  /** AI checks run at the same time in a scheduled run (default 4) */
  VIS_CONCURRENCY?: string;
  DB?: D1Database;
  /** Optional service binding to an origin that is itself a Worker (proxy mode). */
  ORIGIN_SERVICE?: Fetcher;
  AI?: Ai;
  /** app.twinpage.dev (hosted only): signing secret, Polar orders DB, Cloudflare for SaaS */
  APP_SECRET?: string;
  /** optional "Continue with Google / GitHub" on app.twinpage.dev (OAuth client credentials, secrets) */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** sign-in requests per visitor (the IP is never stored) */
  LOGIN_LIMIT?: RateLimit;
  ORDERS_DB?: D1Database;
  /** optional secret: comma-separated sign-in emails left out of the twinpage.dev funnel counts (the owner's own) */
  FUNNEL_IGNORE_EMAILS?: string;
  CF_API_TOKEN?: string;
  CF_ZONE_ID?: string;
  /** set by the hosted app after it has authenticated the account: the dashboard skips its own token check */
  DASHBOARD_PREAUTH?: string;
  /** set for "Connect with Cloudflare" tenants (see originFetch) */
  ORIGIN_MARK?: string;
  /** twinpage-site's private Mailer entrypoint (service binding) for reports and alerts */
  MAILER?: Fetcher;
  /** self-host email: Resend key (secret) + sender, e.g. "Twinpage <reports@example.com>" */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /** where the weekly report and alerts go (self-host / single site); hosted uses the tenant's email */
  REPORT_EMAIL?: string;
  /** Slack / Teams / Zapier webhook URL for alerts, weekly summaries and enquiries */
  ALERT_WEBHOOK?: string;
  /** AI bots to block (comma list of names, e.g. "CCBot,Bytespider"): 403 + robots.txt Disallow */
  BLOCK_BOTS?: string;
  /** "true" = add JSON-LD structured data to pages that have none (default off) */
  SCHEMA?: string;
  /** "true" = agent endpoint (/_agent/mcp, /_agent/ask, /.well-known/mcp.json); default off */
  AGENT_ENDPOINT?: string;
  /** "true" = add the WebMCP script to HTML pages so in-browser agents can use the agent tools (default off) */
  WEBMCP?: string;
  /** "true" = add a Content-Signal line to robots.txt (default off) */
  ROBOTS_SIGNALS?: string;
  /** "true" = RSL licensing file (/.well-known/rsl-license.xml + robots.txt License: line); default off */
  RSL?: string;
  /** "true" = serve the free public AI-readiness grader at /api/grade (twinpage.dev only) */
  GRADER_PUBLIC?: string;
  GRADER_LIMIT?: RateLimit;
  /** per-visitor limit on the agent endpoints (/_agent/ask, MCP ask/read/contact) */
  AGENT_LIMIT?: RateLimit;
  /** Cloudflare Browser Rendering binding: pre-renders JavaScript-only pages for AI bots */
  BROWSER?: Fetcher;
  /** "false" turns JavaScript pre-rendering off (default on when BROWSER is bound) */
  PRERENDER?: string;
  /** cache lifetime (seconds) for twins built from a pre-rendered page; default 21600 (6 h) */
  PRERENDER_TTL?: string;
  /** hosted: the site's plan code (solo_monthly, pro_monthly, agency_monthly, lifetime_*, comp); unset on self-host = no plan limits */
  PLAN?: string;
  /** max browser renders per site per day (default 200) */
  PRERENDER_DAILY?: string;
}

export interface Config {
  originMode: "route" | "proxy";
  originUrl?: URL;
  serveTo: Set<BotCategory>;
  /** who gets the markdown twin: only clients that ask ("request", default) or also AI crawlers by user-agent */
  twinMode: "request" | "crawlers";
  contentSignalTrain: "yes" | "no";
  logHumans: boolean;
  llmsFullMax: number;
  cacheTtl: number;
  /** how the origin is reached: a service binding if configured, else global fetch */
  originFetch: (input: string | Request, init?: RequestInit) => Promise<Response>;
}

function int(v: string | undefined, def: number): number {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : def;
}

export function config(env: Env): Config {
  const proxy = (env.ORIGIN_MODE ?? "route").trim().toLowerCase() === "proxy";
  let originUrl: URL | undefined;
  if (env.ORIGIN_URL) {
    try {
      originUrl = new URL(env.ORIGIN_URL);
    } catch {
      originUrl = undefined;
    }
  }
  if (proxy && !originUrl) throw new Error("ORIGIN_MODE=proxy requires a valid ORIGIN_URL");
  return {
    originMode: proxy ? "proxy" : "route",
    originUrl,
    serveTo: parseServeTo(env.SERVE_TO),
    twinMode: (env.TWIN_MODE ?? "").trim().toLowerCase() === "crawlers" ? "crawlers" : "request",
    contentSignalTrain: (env.CONTENT_SIGNAL_TRAIN ?? "").trim().toLowerCase() === "yes" ? "yes" : "no",
    logHumans: (env.LOG_HUMANS ?? "").trim().toLowerCase() === "true",
    llmsFullMax: int(env.LLMS_FULL_MAX, 50),
    cacheTtl: int(env.CACHE_TTL, 3600),
    originFetch: proxy && env.ORIGIN_SERVICE
      ? (input, init) => env.ORIGIN_SERVICE!.fetch(input as RequestInfo, init)
      : env.ORIGIN_MARK
        // "Connect with Cloudflare" sites: the origin is the customer's own domain, where our small
        // connector script runs; this header tells it to pass our request straight to their site
        ? (input, init) => { const r = new Request(input as RequestInfo, init); const h = new Headers(r.headers); h.set("x-twinpage-origin-fetch", "1"); return fetch(new Request(r, { headers: h })); }
        : (input, init) => fetch(input, init),
  };
}
