import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { env } from "cloudflare:test";
import { call, host, mockOrigin, UA } from "./helpers";
import { MARKETING } from "./fixtures/pages";
import type { Env } from "../src/env";
import { sessionValue } from "../src/dashboard/auth";

const E = env as unknown as Env & { DB: D1Database };
const TOKEN = "test-token";
const DAY = 86_400_000;
const get = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });
const authed = async (url: string) => get(url, { cookie: `twinpage_session=${await sessionValue(TOKEN)}` });
const json = async (url: string) => (await call(await authed(url))).json<any>();

async function seed(now = Date.now()) {
  const rows: [number, string, string | null, string | null, string | null, string, string, number | null][] = [
    [now - 1 * 3600e3, "ai-bot", "GPTBot", "OpenAI", "training", "/", "twin", 400],
    [now - 2 * 3600e3, "ai-bot", "GPTBot", "OpenAI", "training", "/pricing", "twin", 900],
    [now - 3 * 3600e3, "ai-bot", "ChatGPT-User", "OpenAI", "on-demand", "/pricing", "twin", 900],
    [now - 2 * DAY, "ai-bot", "PerplexityBot", "Perplexity", "search", "/pricing", "twin", 900],
    [now - 3 * DAY, "md-request", null, null, null, "/about.md", "twin", 200],
    [now - 10 * DAY, "ai-bot", "ClaudeBot", "Anthropic", "training", "/blog", "twin", 300],
    [now - 40 * DAY, "ai-bot", "ClaudeBot", "Anthropic", "training", "/old", "twin", 100],
    [now - 1 * DAY, "search-engine", "Googlebot", "Google", null, "/", "passthrough", null],
  ];
  for (const r of rows) {
    await E.DB.prepare("INSERT INTO hits (ts, kind, bot, vendor, category, path, served, tokens, status) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,200)").bind(...r).run();
  }
}

beforeEach(async () => { await E.DB.exec("DELETE FROM hits;"); });
afterEach(() => vi.restoreAllMocks());

describe("dashboard auth", () => {
  it("?token= sets an HttpOnly cookie (hash, not the token) and strips the token from the URL", async () => {
    const res = await call(get(`https://site.example/_twinpage?token=${TOKEN}`));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/_twinpage");
    const c = res.headers.get("set-cookie")!;
    expect(c).toContain(`twinpage_session=${await sessionValue(TOKEN)}`);
    expect(c).toMatch(/HttpOnly/);
    expect(c).toMatch(/SameSite=Strict/);
    expect(c).toMatch(/Secure/);
    expect(c).toMatch(/Path=\/_twinpage/);
    expect(c).not.toContain(`=${TOKEN};`);
  });

  it("wrong token -> 401 login page; no cookie -> login page", async () => {
    const bad = await call(get(`https://site.example/_twinpage?token=nope`));
    expect(bad.status).toBe(401);
    expect(bad.headers.get("set-cookie")).toBeNull();
    expect(await bad.text()).toContain("not right");
    const anon = await call(get(`https://site.example/_twinpage`));
    expect(anon.status).toBe(401);
    expect(await anon.text()).toContain("Enter your dashboard token");
  });

  it("with the cookie the dashboard renders with strict security headers", async () => {
    const res = await call(await authed(`https://site.example/_twinpage`));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("AI bot visits");
    expect(html).toContain("View as AI");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const csp = res.headers.get("content-security-policy")!;
    const nonce = csp.match(/'nonce-([^']+)'/)![1];
    expect(html).toContain(`<script nonce="${nonce}">`);
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("API: 401 without auth, Bearer token works", async () => {
    expect((await call(get(`https://site.example/_twinpage/api/summary`))).status).toBe(401);
    expect((await call(get(`https://site.example/_twinpage/api/summary`, { authorization: "Bearer nope" }))).status).toBe(401);
    expect((await call(get(`https://site.example/_twinpage/api/summary`, { authorization: `Bearer ${TOKEN}` }))).status).toBe(200);
  });

  it("no DASHBOARD_TOKEN -> dashboard disabled (404), never a guessable default", async () => {
    const res = await call(get(`https://site.example/_twinpage`), { DASHBOARD_TOKEN: undefined });
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("wrangler secret put DASHBOARD_TOKEN");
    expect((await call(get(`https://site.example/_twinpage/api/summary?token=`), { DASHBOARD_TOKEN: undefined })).status).toBe(404);
    expect((await call(get(`https://site.example/_twinpage?token=`), { DASHBOARD_TOKEN: undefined })).status).toBe(404);
  });

  it("/_twinpage is never proxied to the origin or logged", async () => {
    const { calls } = mockOrigin({});
    await call(get(`https://site.example/_twinpage`, { "user-agent": UA.gptbot }));
    await call(get(`https://site.example/_twinpage/api/bots`, { "user-agent": UA.gptbot }));
    expect(calls).toHaveLength(0);
    expect((await E.DB.prepare("SELECT COUNT(*) n FROM hits").first<{ n: number }>())!.n).toBe(0);
  });
});

describe("dashboard API", () => {
  it("summary: totals, change vs previous range, search engines separate, last seen", async () => {
    await seed();
    const s = await json(`https://site.example/_twinpage/api/summary?range=7d`);
    expect(s).toMatchObject({ range: "7d", visits: 5, previous: 1, change: 4, twins: 5, tokens: 3300, bots: 3, pages: 3, searchEngineVisits: 1 });
    expect(s.lastSeen).toMatchObject({ bot: "GPTBot", path: "/" });
    const s30 = await json(`https://site.example/_twinpage/api/summary?range=30d`);
    expect(s30).toMatchObject({ visits: 6, previous: 1 });
  });

  it("bots: grouped, ordered, unknown clients labelled", async () => {
    await seed();
    const b = await json(`https://site.example/_twinpage/api/bots?range=30d`);
    expect(b.map((r: any) => [r.bot, r.visits, r.category])).toEqual([
      ["GPTBot", 2, "training"], ["ChatGPT-User", 1, "on-demand"], ["PerplexityBot", 1, "search"], ["Tools reading .md pages", 1, "other"], ["ClaudeBot", 1, "training"],
    ]);
    expect(b.find((r: any) => r.bot === "Googlebot")).toBeUndefined();
  });

  it("pages: top pages by AI visits", async () => {
    await seed();
    const p = await json(`https://site.example/_twinpage/api/pages?range=30d`);
    expect(p[0]).toMatchObject({ path: "/pricing", visits: 3, bots: 3 });
  });

  it("pages: /a.md and /a count as one page, /docs/index.md as /docs/", async () => {
    const now = Date.now();
    for (const [kind, path] of [["md-request", "/a.md"], ["ai-bot", "/a"], ["md-request", "/docs/index.md"], ["ai-bot", "/docs/"]]) {
      await E.DB.prepare("INSERT INTO hits (ts, kind, path) VALUES (?1, ?2, ?3)").bind(now, kind, path).run();
    }
    const p = await json(`https://site.example/_twinpage/api/pages?range=7d`);
    expect(p.map((r: any) => [r.path, r.visits]).sort()).toEqual([["/a", 2], ["/docs/", 2]]);
    expect((await json(`https://site.example/_twinpage/api/summary?range=7d`)).pages).toBe(2);
  });

  it("daily: one row per day with zero-filled categories", async () => {
    await seed();
    const d = await json(`https://site.example/_twinpage/api/daily?range=7d`);
    expect(d).toHaveLength(7);
    expect(d.at(-1).date).toBe(new Date().toISOString().slice(0, 10));
    const total = d.reduce((a: number, r: any) => a + r["on-demand"] + r.search + r.training + r.other, 0);
    expect(total).toBe(5);
    expect(Object.keys(d[0]).sort()).toEqual(["date", "on-demand", "other", "search", "training"]);
  });

  it("range is clamped to 1..90 days", async () => {
    expect((await json(`https://site.example/_twinpage/api/daily?range=999d`))).toHaveLength(90);
    expect((await json(`https://site.example/_twinpage/api/daily?range=junk`))).toHaveLength(30);
  });

  it("preview builds a fresh twin with HTML vs twin token counts", async () => {
    const h = host();
    mockOrigin({ "/pricing": MARKETING });
    const r = await json(`${h}/_twinpage/api/preview?path=/pricing`);
    expect(r.served).toBe("twin");
    expect(r.markdown).toContain("# Emergency plumbers in Leeds");
    expect(r.tokens).toBe(Math.ceil(r.markdown.length / 4));
    expect(r.sourceTokens).toBeGreaterThan(r.tokens);
    // preview is not a bot visit
    expect((await E.DB.prepare("SELECT COUNT(*) n FROM hits").first<{ n: number }>())!.n).toBe(0);
  });

  it("preview explains passthroughs and rejects bad paths", async () => {
    const h = host();
    mockOrigin({ "/gone": new Response("x", { status: 410, headers: { "content-type": "text/html" } }) });
    expect(await json(`${h}/_twinpage/api/preview?path=/gone`)).toMatchObject({ served: "passthrough", status: 410, markdown: null });
    for (const bad of ["https://evil.com/", "//evil.com/x", "/_twinpage/api/summary", ""]) {
      const res = await call(await authed(`${h}/_twinpage/api/preview?path=${encodeURIComponent(bad)}`));
      expect(res.status, bad).toBe(400);
    }
  });

  it("setup check reports origin, sitemap, llms source, DB and last bot", async () => {
    const h = host();
    await seed();
    mockOrigin({
      "/": MARKETING,
      "/sitemap.xml": new Response(`<urlset><url><loc>${h}/</loc></url><url><loc>${h}/a</loc></url></urlset>`, { headers: { "content-type": "application/xml" } }),
    });
    const s = await json(`${h}/_twinpage/api/setup`);
    expect(s).toMatchObject({
      mode: "route",
      origin: { ok: true, status: 200, html: true },
      sitemap: { ok: true, urls: 2 },
      llms: { ok: true, source: "twinpage" },
      database: { ok: true, rows: 8 },
    });
    expect(s.lastBot.bot).toBe("GPTBot");
  });

  it("missing D1 gives a clear 503, not a crash", async () => {
    const res = await call(await authed(`https://site.example/_twinpage/api/summary`), { DB: undefined });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "D1 binding DB is not configured" });
  });
});

describe("public stats (opt-in)", () => {
  it("404 by default", async () => {
    expect((await call(get(`https://site.example/_twinpage/api/public`))).status).toBe(404);
  });

  it("PUBLIC_STATS=true: aggregates only, no auth, no paths", async () => {
    await seed();
    const res = await call(get(`https://site.example/_twinpage/api/public`), { PUBLIC_STATS: "true" });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await res.json<any>();
    expect(body).toMatchObject({ range: "30d", visits: 6, twins: 6, bots: 4 });
    expect(body.topBots[0]).toEqual({ bot: "GPTBot", visits: 2 });
    expect(JSON.stringify(body)).not.toContain("/pricing");
  });
});
