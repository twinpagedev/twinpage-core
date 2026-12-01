// SPDX-License-Identifier: MIT
import { Hono } from "hono";
import { classify, twinPath, wantsRendered, wantsTwin, type Classification } from "./classify";
import { config, type Config, type Env } from "./env";
import { isHtml, passthrough } from "./origin";
import { serveRendered, serveTwin, type Served } from "./twin";
import { serveLlmsFullTxt, serveLlmsTxt } from "./llms";
import { logHit, sweep } from "./log";
import { runDue } from "./visibility/run";
import { sendWeeklyReport } from "./report";
import { gradeProduct, gradeSite, publicUrl } from "./readiness";
import { checkBots, generateLlmsTxt, ToolError } from "./tools";
import { blockedResponse, isBlocked, RSL_PATH, rslOn, rslXml, serveRobots } from "./robots";
import { withSchema } from "./schema";
import { agentOn, handleAsk, handleMcp, mcpCard, webmcpOn, webmcpScript, withWebMcp } from "./agent";
import { dashboard } from "./dashboard/routes";

type AppEnv = { Bindings: Env };

/** Add `Link: <url.md>; rel="alternate"` to a human HTML response. Header only. */
function withAlternate(request: Request, res: Response): Response {
  if (request.method !== "GET" || res.status !== 200 || !isHtml(res)) return res;
  const u = new URL(request.url);
  const out = new Response(res.body, res);
  out.headers.append("link", `<${u.origin}${twinPath(u.pathname)}${u.search}>; rel="alternate"; type="text/markdown"`);
  return out;
}

interface PageResult { response: Response; cls: Classification; served: Served; tokens?: number; bytes?: number }

async function handlePage(request: Request, cfg: Config, env: Env, ctx: ExecutionContext): Promise<PageResult> {
  const cls = classify(request);
  if (isBlocked(cls, env)) return { response: blockedResponse(), cls, served: "passthrough" };
  const readOnly = request.method === "GET" || request.method === "HEAD";

  if (readOnly && wantsRendered(cls, cfg.serveTo, cfg.twinMode)) {
    try {
      const out = await serveRendered(request, cls, cfg, env, ctx);
      if (out) return { response: request.method === "HEAD" ? new Response(null, out.response) : out.response, cls, served: out.served };
    } catch (err) {
      console.error("twinpage: render failed, passing through", err);
    }
  }

  if (readOnly && wantsTwin(cls, cfg.serveTo, cfg.twinMode)) {
    try {
      const out = await serveTwin(request, cls, cfg, env, ctx);
      if (out) {
        const response = request.method === "HEAD" ? new Response(null, out.response) : out.response;
        return { response, cls, served: out.served, tokens: out.tokens, bytes: out.bytes };
      }
    } catch (err) {
      // Never break the site: any failure building the twin falls back to the origin.
      console.error("twinpage: twin failed, passing through", err);
    }
  }

  let res = await passthrough(request, cfg);
  try { res = await withSchema(request, res, env); } catch (err) { console.error("twinpage: schema failed", err); }
  try { res = withWebMcp(request, res, env); } catch (err) { console.error("twinpage: webmcp failed", err); }
  if (cls.kind === "search-engine") return { response: res, cls, served: "passthrough" };
  try {
    return { response: withAlternate(request, res), cls, served: "html" };
  } catch {
    return { response: res, cls, served: "html" };
  }
}

/** Last resort: hand the request to the origin untouched. */
async function fallback(request: Request, env: Env): Promise<Response> {
  try {
    return await passthrough(request, config(env));
  } catch (err) {
    console.error("twinpage: origin unreachable", err);
    // route mode: plain fetch(request) still reaches the origin behind the route
    if ((env.ORIGIN_MODE ?? "route") !== "proxy") return fetch(request);
    return new Response("Bad gateway", { status: 502 });
  }
}

export const app = new Hono<AppEnv>();

// Hono turns thrown errors into its own 500; never let that reach visitors.
app.onError((err, c) => {
  console.error("twinpage: error, passing through", err);
  return fallback(c.req.raw, c.env);
});

const ctxOf = (c: { executionCtx: unknown }) => c.executionCtx as ExecutionContext;

app.route("/_twinpage", dashboard);

// Free public AI-readiness grader (twinpage.dev only). Rate-limited per visitor
// (the IP is used for the limit only, never stored); results cached per site for an hour.
app.get("/api/grade", async (c, next) => {
  if (c.env.GRADER_PUBLIC !== "true") return next();
  const headers = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" };
  const target = publicUrl(c.req.query("url") ?? "");
  if (!target) return new Response(JSON.stringify({ error: "enter a public website address, like example.com" }), { status: 400, headers });
  const product = c.req.query("type") === "product";
  const key = new Request(product ? `https://grader.twinpage.internal/product${target.pathname}?h=${target.hostname}` : `https://grader.twinpage.internal/${target.hostname}${target.pathname}`);
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, { headers });
  if (c.env.GRADER_LIMIT) {
    const { success } = await c.env.GRADER_LIMIT.limit({ key: c.req.header("cf-connecting-ip") ?? "anon" });
    if (!success) return new Response(JSON.stringify({ error: "too many checks, try again in a minute" }), { status: 429, headers });
  }
  try {
    const body = JSON.stringify(product ? await gradeProduct(target.toString()) : await gradeSite(target.toString()));
    ctxOf(c).waitUntil(cache.put(key, new Response(body, { headers: { "cache-control": "public, max-age=3600" } })));
    return new Response(body, { headers });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "grading failed" }), { status: 502, headers });
  }
});
// Free public tools (twinpage.dev only): llms.txt generator and AI bot checker.
// Same rules as the grader: public sites only, rate-limited per visitor (IP not stored), cached an hour.
for (const [route, kind, run] of [["/api/llms", "llms", generateLlmsTxt], ["/api/bots", "bots", checkBots]] as const) {
  app.get(route, async (c, next) => {
    if (c.env.GRADER_PUBLIC !== "true") return next();
    const headers = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" };
    const target = publicUrl(c.req.query("url") ?? "");
    if (!target) return new Response(JSON.stringify({ error: "enter a public website address, like example.com" }), { status: 400, headers });
    const key = new Request(`https://tools.twinpage.internal/${kind}-v2/${target.hostname}`);
    const cache = (caches as unknown as { default: Cache }).default;
    const hit = await cache.match(key);
    if (hit) return new Response(hit.body, { headers });
    if (c.env.GRADER_LIMIT) {
      const { success } = await c.env.GRADER_LIMIT.limit({ key: `${kind}:${c.req.header("cf-connecting-ip") ?? "anon"}` });
      if (!success) return new Response(JSON.stringify({ error: "too many checks, try again in a minute" }), { status: 429, headers });
    }
    try {
      const body = JSON.stringify(await run(target.toString()));
      ctxOf(c).waitUntil(cache.put(key, new Response(body, { headers: { "cache-control": "public, max-age=3600" } })));
      return new Response(body, { headers });
    } catch (e) {
      const msg = e instanceof ToolError ? e.message : "the check failed, try again";
      return new Response(JSON.stringify({ error: msg }), { status: e instanceof ToolError ? 422 : 502, headers });
    }
  });
}
app.get("/_twinpage/", (c) => c.redirect("/_twinpage", 301));

// Agent endpoint (MCP + ask + discovery card)
app.all("/_agent/mcp", async (c, next) => agentOn(c.env) ? handleMcp({ request: c.req.raw, cfg: config(c.env), env: c.env, ctx: ctxOf(c) }) : next());
app.get("/_agent/ask", async (c, next) => agentOn(c.env) ? handleAsk({ request: c.req.raw, cfg: config(c.env), env: c.env, ctx: ctxOf(c) }) : next());
app.get("/_agent/webmcp.js", async (c, next) => webmcpOn(c.env)
  ? new Response(webmcpScript(), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600" } })
  : next());
app.get("/.well-known/mcp.json", async (c, next) => agentOn(c.env) ? mcpCard(c.req.raw, c.env) : next());

app.get(RSL_PATH, async (c, next) => rslOn(c.env)
  ? new Response(rslXml(config(c.env).contentSignalTrain), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } })
  : next());

app.on(["GET", "HEAD"], "/robots.txt", async (c, next) => {
  const cfg = config(c.env);
  let res: Response | null = null;
  try { res = await serveRobots(c.req.raw, cfg, c.env); } catch (err) { console.error("twinpage: robots failed, passing through", err); }
  if (!res) return next();
  ctxOf(c).waitUntil(logHit(c.env, cfg, { request: c.req.raw, cls: classify(c.req.raw), response: res, served: "passthrough" }));
  return res;
});

for (const [path, serve] of [["/llms.txt", serveLlmsTxt], ["/llms-full.txt", serveLlmsFullTxt]] as const) {
  app.on(["GET", "HEAD"], path, async (c) => {
    const cfg = config(c.env);
    const res = await serve(c.req.raw, cfg, c.env, ctxOf(c));
    const served = res.headers.get("x-twinpage") === "llms" ? "llms" : "passthrough";
    ctxOf(c).waitUntil(logHit(c.env, cfg, { request: c.req.raw, cls: classify(c.req.raw), response: res, served }));
    return c.req.method === "HEAD" ? new Response(null, res) : res;
  });
}

app.all("*", async (c) => {
  const cfg = config(c.env);
  const r = await handlePage(c.req.raw, cfg, c.env, ctxOf(c));
  // logging runs after the response, and logHit swallows its own errors
  ctxOf(c).waitUntil(logHit(c.env, cfg, { request: c.req.raw, ...r }));
  return r.response;
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await app.fetch(request, env, ctx);
    } catch (err) {
      console.error("twinpage: unhandled error, passing through", err);
      return fallback(request, env);
    }
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(sweep(env).then((r) => console.log("twinpage: retention sweep", r)));
    if (env.VIS_DOMAIN) {
      const domain = env.VIS_DOMAIN;
      ctx.waitUntil((async () => {
        const n = await runDue(env, domain).catch((e) => { console.error("twinpage: visibility run failed", e); return 0; });
        console.log("twinpage: visibility checks", n);
        // Monday: weekly email report (after the checks, so it has fresh numbers)
        if (new Date().getUTCDay() === 1) await sendWeeklyReport(env, domain).catch((e) => console.error("twinpage: weekly report failed", e));
      })());
    }
  },
} satisfies ExportedHandler<Env>;
