// SPDX-License-Identifier: AGPL-3.0-only
/** /_twinpage: dashboard page + JSON API. Never passed to the origin, never logged. */
import { Hono } from "hono";
import { config, type Env } from "../env";
import { authState, configuredHash, sessionCookie, shareSig, shareValid, tokenMatches } from "./auth";
import { aiVisits, ApiError, bots, daily, pageLoop, pages, parseRange, preview, publicStats, setup, summary } from "./api";
import { dashboardHtml, loginHtml } from "./ui";
import { addCompetitor, addPrompt, answerHistory, askedText, backfillSentiment, checkOne, visibilityTrend, youName, listPrompts, removeCompetitor, removePrompt, visibilityReport } from "../visibility/run";
import { suggestQuestions, withoutBrand } from "../visibility/suggest";
import { brandTerms } from "../visibility/analyze";
import { fetchOriginHtml, isHtml } from "../origin";
import { buildTwinFromResponse } from "../twin";
import { enabledEngines } from "../visibility/engines";
import { emailConfigured } from "../email";
import { gradeSite } from "../readiness";
import { draftFacts, factsText, getFacts, saveFacts } from "../facts";
import { contentBrief, recommend } from "../visibility/sentiment";
import { refreshVolumes } from "../visibility/volume";
import { reportHtml, reportPdf } from "../pdf";
import { checkProfile, MARKETS, marketOf } from "../profile";
import { sendWebhook, validWebhook } from "../webhook";
import { PITCH_DAILY_CAP, prospectHtml, prospectReport, usageTake } from "../pitch";
import { redditThreads } from "../reddit";
import { agentOn, webmcpOn } from "../agent";
import { _clearFactsCache, schemaOn } from "../schema";
import { blockedBots, rslOn, signalsOn } from "../robots";
import { AI_BOTS } from "../bots";
import { hooks } from "../hooks";

export const VERSION = "0.0.1";

function secureHeaders(h: Headers, nonce?: string) {
  h.set("cache-control", "no-store");
  h.set("x-robots-tag", "noindex, nofollow");
  h.set("referrer-policy", "same-origin");
  h.set("x-content-type-options", "nosniff");
  h.set("x-frame-options", "DENY");
  if (nonce) {
    h.set(
      "content-security-policy",
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    );
  }
}

const nonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));

export const dashboard = new Hono<{ Bindings: Env }>();

// Read-only shared report (no login): signed, expiring link.
dashboard.get("/share/:exp/:sig", async (c) => {
  const exp = Number(c.req.param("exp"));
  if (!(await shareValid(c.env, exp, c.req.param("sig")))) {
    const res = new Response("This report link has expired or was revoked.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    secureHeaders(res.headers);
    return res;
  }
  const html = await reportHtml(c.env, visDomain(c), Number(c.req.query("days")) === 90 ? 90 : 30);
  const res = new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  secureHeaders(res.headers);
  res.headers.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
  return res;
});

dashboard.get("/", async (c) => {
  const url = new URL(c.req.url);
  const n = nonce();
  const token = url.searchParams.get("token");
  const env = c.env;

  if (token !== null && (await configuredHash(env))) {
    if (await tokenMatches(token, env)) {
      const res = new Response(null, { status: 302, headers: { location: "/_twinpage" } });
      res.headers.append("set-cookie", await sessionCookie(env, url.protocol === "https:"));
      secureHeaders(res.headers);
      return res;
    }
    const res = new Response(loginHtml(url.host, n, "bad-token"), { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
    secureHeaders(res.headers, n);
    return res;
  }

  const state = await authState(c.req.raw, env);
  const ok = state === "ok";
  const whiteLabel = (env.WHITE_LABEL ?? "").toLowerCase() === "true";
  const hosted = !!env.SITE && !env.DASHBOARD_TOKEN;
  const html = ok ? dashboardHtml(url.host, n, VERSION, whiteLabel, env.DASHBOARD_PREAUTH === "app") : loginHtml(url.host, n, state === "disabled" ? "disabled" : "anonymous", whiteLabel, hosted);
  const res = new Response(html, { status: ok ? 200 : state === "disabled" ? 404 : 401, headers: { "content-type": "text/html; charset=utf-8" } });
  secureHeaders(res.headers, n);
  return res;
});

// Registered before the auth middleware: opt-in, aggregate-only, CORS-open.
dashboard.get("/api/public", async (c) => {
  if ((c.env.PUBLIC_STATS ?? "").toLowerCase() !== "true") return c.json({ error: "not found" }, 404);
  const res = c.json(await publicStats(c.env));
  res.headers.set("cache-control", "public, max-age=60");
  res.headers.set("access-control-allow-origin", "*");
  return res;
});

dashboard.use("/api/*", async (c, next) => {
  const state = await authState(c.req.raw, c.env);
  if (state !== "ok") {
    const res = c.json({ error: state === "disabled" ? "dashboard disabled: set DASHBOARD_TOKEN" : "unauthorized" }, state === "disabled" ? 404 : 401);
    secureHeaders(res.headers);
    return res;
  }
  await next();
  secureHeaders(c.res.headers);
});

dashboard.onError((err, c) => {
  if (err instanceof ApiError) {
    const res = c.json({ error: err.message }, err.status as 400);
    secureHeaders(res.headers);
    return res;
  }
  console.error("twinpage: dashboard api error", err);
  return c.json({ error: "internal error" }, 500);
});

dashboard.get("/api/summary", async (c) => c.json(await summary(c.env, parseRange(c.req.query("range")).days)));
dashboard.get("/api/bots", async (c) => c.json(await bots(c.env, parseRange(c.req.query("range")).days)));
dashboard.get("/api/pages", async (c) => c.json(await pages(c.env, parseRange(c.req.query("range")).days)));
dashboard.get("/api/daily", async (c) => c.json(await daily(c.env, parseRange(c.req.query("range")).days)));
// Email reports: where they go (masked) and, on hosted, an on/off switch.
const maskEmail = (e: string) => e.replace(/^(.)[^@]*(@.*)$/, "$1•••$2");
// Settings: email reports and AI bot access. Hosted sites change them here;
// self-host sets REPORT_EMAIL / BLOCK_BOTS / ROBOTS_SIGNALS on the Worker.
dashboard.get("/api/settings", async (c) => {
  const bots = AI_BOTS.map((b) => ({ name: b.name, vendor: b.vendor, category: b.category }));
  const common = { emailConfigured: emailConfigured(c.env), bots, blockedBots: blockedBots(c.env), robotsSignals: signalsOn(c.env), webmcp: webmcpOn(c.env), twinMode: config(c.env).twinMode, schema: schemaOn(c.env), rsl: rslOn(c.env), agentEndpoint: agentOn(c.env), market: marketOf(c.env), markets: MARKETS, webhook: c.env.ALERT_WEBHOOK ? c.env.ALERT_WEBHOOK.replace(/^(https:\/\/[^/]+\/).{6,}$/, "$1…") : null };
  if (c.env.SITE && c.env.DB) {
    const t = await c.env.DB.prepare("SELECT owner_email, email_reports FROM tenants WHERE hostname = ?1").bind(c.env.SITE).first<{ owner_email: string; email_reports: number }>().catch(() => null);
    if (t) return c.json({ ...common, emailReports: t.email_reports === 1, reportEmail: maskEmail(t.owner_email), canToggle: true });
  }
  return c.json({ ...common, emailReports: !!c.env.REPORT_EMAIL, reportEmail: c.env.REPORT_EMAIL ? maskEmail(c.env.REPORT_EMAIL) : null, canToggle: false });
});
dashboard.post("/api/settings/test-webhook", async (c) => {
  const ok = await sendWebhook(c.env, "test", visDomain(c), `Twinpage is connected for ${visDomain(c)}. You'll get alerts here when AI answers change.`);
  return ok ? c.json({ ok }) : c.json({ error: "no webhook set, or it didn't answer 200" }, 400);
});
dashboard.post("/api/settings", async (c) => {
  const body = await jsonBody(c.req.raw);
  if (!c.env.SITE || !c.env.DB) throw new ApiError(400, "on a self-hosted Worker, set REPORT_EMAIL, BLOCK_BOTS and ROBOTS_SIGNALS in wrangler.toml");
  const sets: string[] = [];
  const args: unknown[] = [];
  if ("emailReports" in body) { sets.push(`email_reports = ?${args.length + 1}`); args.push(body.emailReports ? 1 : 0); }
  if ("robotsSignals" in body) { sets.push(`robots_signals = ?${args.length + 1}`); args.push(body.robotsSignals ? 1 : 0); }
  if ("market" in body) {
    const m = MARKETS.find((x) => x.code === Number(body.market));
    if (!m) throw new ApiError(400, "unknown market");
    sets.push(`vis_location = ?${args.length + 1}`); args.push(m.code);
    sets.push(`vis_language = ?${args.length + 1}`); args.push(m.language);
  }
  if ("webhook" in body) {
    const raw = String(body.webhook ?? "").trim();
    const url = raw ? validWebhook(raw) : null;
    if (raw && !url) throw new ApiError(400, "webhook must be a public https URL (Slack, Teams, Zapier…)");
    sets.push(`webhook_url = ?${args.length + 1}`); args.push(url);
  }
  if ("webmcp" in body) { sets.push(`webmcp = ?${args.length + 1}`); args.push(body.webmcp ? 1 : 0); }
  if ("twinMode" in body) { sets.push(`twin_mode = ?${args.length + 1}`); args.push(body.twinMode === "crawlers" ? "crawlers" : "request"); }
  if ("schema" in body) { sets.push(`schema_inject = ?${args.length + 1}`); args.push(body.schema ? 1 : 0); }
  if ("rsl" in body) { sets.push(`rsl = ?${args.length + 1}`); args.push(body.rsl ? 1 : 0); }
  if ("agentEndpoint" in body) { sets.push(`agent_endpoint = ?${args.length + 1}`); args.push(body.agentEndpoint ? 1 : 0); }
  if ("blockedBots" in body) {
    if (!Array.isArray(body.blockedBots)) throw new ApiError(400, "blockedBots must be a list");
    const known = new Set(AI_BOTS.map((b) => b.name));
    const list = [...new Set((body.blockedBots as unknown[]).map(String).filter((n) => known.has(n)))];
    sets.push(`blocked_bots = ?${args.length + 1}`); args.push(list.join(","));
  }
  if (!sets.length) throw new ApiError(400, "nothing to change");
  const r = await c.env.DB.prepare(`UPDATE tenants SET ${sets.join(", ")} WHERE hostname = ?${args.length + 1}`).bind(...args, c.env.SITE).run();
  if (!(r.meta.changes ?? 0)) throw new ApiError(404, "site not found");
  hooks.settingsChanged();
  return c.json({ ok: true });
});
// AI-readiness of this site, graded through Twinpage itself (what agents really get).
dashboard.get("/api/readiness", async (c) => {
  const { app } = await import("../index");
  const self = new URL(c.req.url).origin;
  const ctx = c.executionCtx as ExecutionContext;
  const fetcher = ((input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input as RequestInfo, init);
    return new URL(req.url).origin === self ? app.fetch(req, c.env, ctx) : fetch(req);
  }) as typeof fetch;
  try {
    return c.json(await gradeSite(self + "/", fetcher));
  } catch (e) {
    throw new ApiError(502, e instanceof Error ? e.message : "grading failed");
  }
});
// Client report: PDF via Browser Rendering (or printable HTML without it)
dashboard.get("/api/report", async (c) => {
  const days = parseRange(c.req.query("range") ?? "30d").days;
  const domain = visDomain(c);
  const html = await reportHtml(c.env, domain, days);
  const pdf = c.req.query("format") === "html" ? null : await reportPdf(c.env, html);
  const name = `ai-search-report-${domain}-${new Date().toISOString().slice(0, 10)}`;
  if (pdf) return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"`, "cache-control": "no-store" } });
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
});
// Google Business Profile vs the fact sheet
dashboard.post("/api/profile-check", async (c) => {
  const body = await jsonBody(c.req.raw);
  const facts = await getFacts(c.env, needDb(c.env)).catch(() => null);
  const domain = visDomain(c);
  const query = String(body.query ?? "").trim() || [facts?.name || youName(domain, c.env.VIS_BRAND), facts?.address || facts?.areaServed || ""].filter(Boolean).join(" ");
  try {
    return c.json(await checkProfile(c.env, domain, facts, query));
  } catch (e) {
    throw new ApiError(502, e instanceof Error ? e.message : "profile check failed");
  }
});
// Enquiries AI agents sent through the agent endpoint
dashboard.get("/api/leads", async (c) => {
  const { results } = await needDb(c.env).prepare("SELECT id, ts, name, email, message, agent FROM agent_leads WHERE site = ?1 ORDER BY ts DESC LIMIT 50").bind(c.env.SITE ?? "").all();
  return c.json({ leads: results, endpoint: `${new URL(c.req.url).origin}/_agent/mcp`, on: agentOn(c.env) });
});
// Brand fact sheet
dashboard.get("/api/facts", async (c) => c.json({ facts: await getFacts(c.env, needDb(c.env)) }));
dashboard.put("/api/facts", async (c) => {
  const body = await jsonBody(c.req.raw);
  try {
    const facts = await saveFacts(c.env, needDb(c.env), body);
    _clearFactsCache();
    return c.json({ facts });
  } catch (e) {
    const issue = (e as { issues?: Array<{ path: unknown[]; message: string }> }).issues?.[0];
    throw new ApiError(400, issue ? `${issue.path.join(".") || "facts"}: ${issue.message}` : "invalid facts");
  }
});
/** Plan features (hosted). Self-host has no PLAN and no limits. Matches the pricing table. */
const SHARE_PLANS = new Set(["pro_monthly", "agency_monthly", "lifetime_agency", "comp"]);
const PROSPECT_PLANS = new Set(["agency_monthly", "comp"]);
const planAllows = (env: Env, plans: Set<string>) => !env.PLAN || plans.has(env.PLAN);

// Prospect report (agencies): audit someone else's site; HTML or PDF.
dashboard.post("/api/prospect", async (c) => {
  if (!planAllows(c.env, PROSPECT_PLANS)) throw new ApiError(403, "prospect audits are part of the Agency plan");
  const body = await jsonBody(c.req.raw);
  const db = needDb(c.env);
  if (!enabledEngines(c.env).length) throw new ApiError(409, "needs an AI engine (DataForSEO or an API key)");
  if (!(await usageTake(c.env, db, "prospect", PITCH_DAILY_CAP))) throw new ApiError(429, `limit of ${PITCH_DAILY_CAP} prospect reports a day`);
  let r;
  try { r = await prospectReport(c.env, { url: String(body.url ?? ""), questions: Array.isArray(body.questions) ? body.questions.map(String) : [] }); }
  catch (e) { throw new ApiError(400, e instanceof Error ? e.message : "report failed"); }
  const white = (c.env.WHITE_LABEL ?? "").toLowerCase() === "true";
  const html = prospectHtml(r, white, visDomain(c));
  const pdf = body.format === "html" ? null : await reportPdf(c.env, html);
  if (pdf) return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="ai-search-audit-${r.domain}.pdf"`, "cache-control": "no-store" } });
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
});
// Reddit threads about your brand and topics (AI often cites Reddit)
dashboard.post("/api/reddit", async (c) => {
  await jsonBody(c.req.raw);
  const db = needDb(c.env);
  if (!(await usageTake(c.env, db, "reddit", 20))) throw new ApiError(429, "limit of 20 Reddit checks a day");
  try { return c.json({ threads: await redditThreads(c.env, db, visDomain(c)) }); }
  catch (e) { throw new ApiError(502, e instanceof Error ? e.message : "reddit check failed"); }
});
dashboard.post("/api/share", async (c) => {
  if (!planAllows(c.env, SHARE_PLANS)) throw new ApiError(403, "share links are part of the Pro and Agency plans");
  const body = await jsonBody(c.req.raw);
  const days = Number(body.days) === 90 ? 90 : 30;
  const exp = Date.now() + days * 86_400_000;
  const sig = await shareSig(c.env, exp);
  if (!sig) throw new ApiError(409, "set a dashboard token first");
  return c.json({ url: `${new URL(c.req.url).origin}/_twinpage/share/${exp}/${sig}`, expires: exp });
});
dashboard.get("/api/ai-visits", async (c) => c.json(await aiVisits(c.env, parseRange(c.req.query("range")).days)));
dashboard.get("/api/loop", async (c) => c.json(await pageLoop(c.env, parseRange(c.req.query("range")).days, visDomain(c))));
dashboard.get("/api/preview", async (c) =>
  c.json(await preview(c.req.raw, c.req.query("path") ?? null, config(c.env), c.env, c.executionCtx as unknown as ExecutionContext)),
);
dashboard.get("/api/setup", async (c) => c.json(await setup(c.req.raw, config(c.env), c.env)));

// ---- AI visibility (questions asked to AI engines; see src/visibility)
const visDomain = (c: { env: Env; req: { url: string } }) => c.env.SITE || c.env.VIS_DOMAIN || new URL(c.req.url).hostname.replace(/^www\./, "");
const needDb = (env: Env) => { if (!env.DB) throw new ApiError(503, "D1 binding DB is not configured"); return env.DB; };
const jsonBody = async (req: Request) => {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new ApiError(415, "send application/json");
  try { return (await req.json()) as Record<string, unknown>; } catch { throw new ApiError(400, "invalid JSON"); }
};

dashboard.get("/api/visibility", async (c) => {
  const db = needDb(c.env);
  return c.json({ domain: visDomain(c), configured: enabledEngines(c.env).length > 0, offReason: c.env.VIS_OFF_REASON ?? null, ...(await visibilityReport(c.env, db, visDomain(c))) });
});
dashboard.post("/api/visibility/prompts", async (c) => {
  const body = await jsonBody(c.req.raw);
  try {
    const p = await addPrompt(c.env, needDb(c.env), String(body.prompt ?? ""), Date.now(), { persona: body.persona ? String(body.persona) : undefined, city: body.city ? String(body.city) : undefined });
    // look up how often people ask about this (in the background)
    (c.executionCtx as ExecutionContext).waitUntil(refreshVolumes(c.env, needDb(c.env)).catch(() => 0));
    return c.json(p, 201);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, e instanceof Error ? e.message : "invalid question");
  }
});
dashboard.delete("/api/visibility/prompts/:id", async (c) => {
  const ok = await removePrompt(c.env, needDb(c.env), Number(c.req.param("id")));
  return ok ? c.json({ ok: true }) : c.json({ error: "not found" }, 404);
});
dashboard.post("/api/visibility/competitors", async (c) => {
  const body = await jsonBody(c.req.raw);
  try {
    return c.json(await addCompetitor(c.env, needDb(c.env), String(body.name ?? "")), 201);
  } catch (e) {
    throw new ApiError(400, e instanceof Error ? e.message : "invalid competitor");
  }
});
dashboard.delete("/api/visibility/competitors/:id", async (c) => {
  const ok = await removeCompetitor(c.env, needDb(c.env), Number(c.req.param("id")));
  return ok ? c.json({ ok: true }) : c.json({ error: "not found" }, 404);
});
// First-run setup (new hosted sites): questions + a draft fact sheet from the homepage, so nothing starts empty.
dashboard.post("/api/autosetup", async (c) => {
  await jsonBody(c.req.raw);
  const db = needDb(c.env);
  const domain = visDomain(c);
  const cfg = config(c.env);
  const home = new URL("/", c.req.url);
  const res = await fetchOriginHtml(home, "/", cfg);
  if (res.status !== 200 || !isHtml(res)) { await res.body?.cancel(); throw new ApiError(502, `homepage answered ${res.status}`); }
  const built = await buildTwinFromResponse(res, home, c.env);
  if (!("twin" in built)) throw new ApiError(422, "the homepage has too little text to read");
  const out: { questions: string[]; facts: boolean } = { questions: [], facts: false };
  if (!(await getFacts(c.env, db))) {
    const f = await draftFacts(c.env, built.twin.markdown, domain);
    if (f) { await saveFacts(c.env, db, f); _clearFactsCache(); out.facts = true; }
  }
  if (!(await listPrompts(c.env, db)).length && enabledEngines(c.env).length) {
    const s = await suggestQuestions(built.twin.markdown, domain, c.env).catch(() => ({ questions: [] as string[] }));
    for (const q of withoutBrand(s.questions, brandTerms(domain, c.env.VIS_BRAND)).slice(0, 5)) {
      try { await addPrompt(c.env, db, q); out.questions.push(q); } catch { /* limit reached */ }
    }
    c.executionCtx.waitUntil(refreshVolumes(c.env, db).catch(() => 0));
  }
  return c.json(out);
});

// Suggest questions from the site's own homepage twin (not saved; the owner picks).
dashboard.post("/api/visibility/suggest", async (c) => {
  await jsonBody(c.req.raw);
  if (!enabledEngines(c.env).length) throw new ApiError(409, c.env.VIS_OFF_REASON ?? "no AI engine configured");
  const cfg = config(c.env);
  const home = new URL("/", c.req.url);
  const res = await fetchOriginHtml(home, "/", cfg);
  if (res.status !== 200 || !isHtml(res)) { await res.body?.cancel(); throw new ApiError(502, `homepage answered ${res.status}`); }
  const built = await buildTwinFromResponse(res, home, c.env);
  if (!("twin" in built)) throw new ApiError(422, "the homepage has too little text to read");
  const domain = visDomain(c);
  const out = await suggestQuestions(built.twin.markdown, domain, c.env).catch((e) => { throw new ApiError(502, e instanceof Error ? e.message : "suggestion failed"); });
  const tracked = new Set((await listPrompts(c.env, needDb(c.env))).map((p) => p.prompt.toLowerCase()));
  const questions = withoutBrand(out.questions, brandTerms(domain, c.env.VIS_BRAND)).filter((q) => !tracked.has(q.toLowerCase()));
  return c.json({ engine: out.engine, questions });
});

// Content brief for one question (Workers AI over the latest answers, sources and fact sheet).
dashboard.post("/api/visibility/brief", async (c) => {
  const db = needDb(c.env);
  const body = await jsonBody(c.req.raw);
  const p = (await listPrompts(c.env, db)).find((x) => x.id === Number(body.prompt_id));
  if (!p) throw new ApiError(404, "question not found");
  const { results } = await db.prepare(`SELECT r.engine, r.answer, r.excerpt, r.sources FROM vis_results r
      JOIN (SELECT engine, MAX(ts) AS ts FROM vis_results WHERE site IS ?1 AND prompt_id = ?2 AND error IS NULL GROUP BY engine) l ON l.engine = r.engine AND l.ts = r.ts
      WHERE r.site IS ?1 AND r.prompt_id = ?2`).bind(c.env.SITE ?? null, p.id).all<{ engine: string; answer: string | null; excerpt: string | null; sources: string | null }>();
  if (!results.length) throw new ApiError(409, "run this question first");
  const domain = visDomain(c);
  const facts = await getFacts(c.env, db).catch(() => null);
  try {
    const markdown = await contentBrief(c.env, { question: askedText(p), brand: facts?.name || youName(domain, c.env.VIS_BRAND), site: domain, facts: facts ? factsText(facts) : "", answers: results.map((r) => ({ engine: r.engine, text: r.answer ?? r.excerpt ?? "", sources: JSON.parse(r.sources ?? "[]") })) });
    return c.json({ markdown });
  } catch (e) {
    throw new ApiError(502, e instanceof Error ? e.message : "brief failed");
  }
});
// "How to win this question": Workers AI reads the latest answers + sources for one question.
dashboard.post("/api/visibility/recommend", async (c) => {
  const db = needDb(c.env);
  const body = await jsonBody(c.req.raw);
  const p = (await listPrompts(c.env, db)).find((x) => x.id === Number(body.prompt_id));
  if (!p) throw new ApiError(404, "question not found");
  const { results } = await db.prepare(`SELECT r.engine, r.answer, r.excerpt, r.sources, r.mentioned FROM vis_results r
      JOIN (SELECT engine, MAX(ts) AS ts FROM vis_results WHERE site IS ?1 AND prompt_id = ?2 AND error IS NULL GROUP BY engine) l ON l.engine = r.engine AND l.ts = r.ts
      WHERE r.site IS ?1 AND r.prompt_id = ?2`).bind(c.env.SITE ?? null, p.id).all<{ engine: string; answer: string | null; excerpt: string | null; sources: string | null; mentioned: number }>();
  if (!results.length) throw new ApiError(409, "run this question first");
  const domain = visDomain(c);
  const facts = await getFacts(c.env, db).catch(() => null);
  try {
    return c.json(await recommend(c.env, {
      question: p.prompt,
      brand: facts?.name || youName(domain, c.env.VIS_BRAND),
      facts: facts ? factsText(facts) : "",
      answers: results.map((r) => ({ engine: r.engine, text: r.answer ?? r.excerpt ?? "", sources: JSON.parse(r.sources ?? "[]"), named: r.mentioned === 1 })),
    }));
  } catch (e) {
    throw new ApiError(502, e instanceof Error ? e.message : "recommendation failed");
  }
});

dashboard.get("/api/visibility/trend", async (c) => c.json(await visibilityTrend(c.env, needDb(c.env), parseRange(c.req.query("range") ?? "90d").days)));
dashboard.get("/api/visibility/history", async (c) => c.json(await answerHistory(c.env, needDb(c.env), Number(c.req.query("prompt_id")))));

dashboard.post("/api/visibility/run", async (c) => {
  const db = needDb(c.env);
  const body = await jsonBody(c.req.raw);
  const id = Number(body.prompt_id);
  const p = (await listPrompts(c.env, db)).find((x) => x.id === id);
  if (!p) throw new ApiError(404, "question not found");
  const allEngines = enabledEngines(c.env);
  if (!allEngines.length) throw new ApiError(409, c.env.VIS_OFF_REASON ?? "no AI engine configured: set DATAFORSEO_LOGIN + DATAFORSEO_PASSWORD, or ANTHROPIC_API_KEY / OPENAI_API_KEY / PERPLEXITY_API_KEY");
  // cooldown per engine: a re-run only retries engines without a fresh successful answer
  const { results: fresh } = await db.prepare("SELECT DISTINCT engine FROM vis_results WHERE prompt_id = ?1 AND site IS ?2 AND ts > ?3 AND error IS NULL").bind(id, c.env.SITE ?? null, Date.now() - 10 * 60_000).all<{ engine: string }>();
  const skip = new Set(fresh.map((r) => r.engine));
  const engines = allEngines.filter((e) => !skip.has(e.id));
  if (!engines.length) throw new ApiError(429, "checked less than 10 minutes ago");
  // Some engines (Google AI Overviews) can take over a minute. Cloudflare drops a
  // response that sends nothing for 100s, so stream whitespace until the JSON is
  // ready (leading whitespace is valid JSON).
  const work = Promise.all(engines.map((e) => checkOne(c.env, db, visDomain(c), p, e)));
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const w = writable.getWriter();
  const enc = new TextEncoder();
  const ping = setInterval(() => { w.write(enc.encode(" ")).catch(() => {}); }, 15_000);
  work
    .then((results) => JSON.stringify({ results }), (e) => JSON.stringify({ error: e instanceof Error ? e.message : "run failed" }))
    .then(async (body) => { clearInterval(ping); await w.write(enc.encode(body)); await w.close(); })
    .catch(() => clearInterval(ping));
  // the checks finish (and are stored) even if the browser goes away
  (c.executionCtx as ExecutionContext).waitUntil(work.catch(() => {}));
  (c.executionCtx as ExecutionContext).waitUntil(work.then(() => backfillSentiment(c.env, db, visDomain(c), 5)).catch(() => {}));
  return new Response(readable, { headers: { "content-type": "application/json; charset=utf-8" } });
});
dashboard.all("*", (c) => c.json({ error: "not found" }, 404));
