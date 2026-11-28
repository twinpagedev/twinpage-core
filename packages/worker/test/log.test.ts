import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { env, createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import worker from "../src/index";
import { call, host, mockOrigin, UA } from "./helpers";
import { logHit, sweep, RETENTION_DAYS } from "../src/log";
import { classify } from "../src/classify";
import { config, type Env } from "../src/env";
import { MARKETING } from "./fixtures/pages";

const E = env as unknown as Env & { DB: D1Database };
const rows = async () => (await E.DB.prepare("SELECT * FROM hits ORDER BY id").all<Record<string, unknown>>()).results;
const get = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

beforeEach(async () => {
  await E.DB.exec("DELETE FROM hits; DELETE FROM human_daily;");
});
afterEach(() => vi.restoreAllMocks());

describe("hit logging", () => {
  it("logs an AI bot twin hit with bot, vendor, category, tokens and bytes", async () => {
    const h = host();
    mockOrigin({ "/pricing": MARKETING });
    const res = await call(get(`${h}/pricing?email=someone@example.com`, { "user-agent": UA.gptbot, "cf-connecting-ip": "203.0.113.9" }));
    const body = await res.text();
    const [r] = await rows();
    expect(r).toMatchObject({
      kind: "ai-bot", bot: "GPTBot", vendor: "OpenAI", category: "training",
      path: "/pricing", status: 200, served: "twin",
      tokens: Number(res.headers.get("x-markdown-tokens")),
      bytes: new TextEncoder().encode(body).length,
    });
    expect(typeof r.ts).toBe("number");
  });

  it("stores no IP, user agent or query string anywhere", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    await call(get(`${h}/?token=SECRET123`, { "user-agent": UA.claudebot, "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.7" }));
    const cols = (await E.DB.prepare("PRAGMA table_info(hits)").all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).not.toContain("ip");
    const dump = JSON.stringify(await rows());
    for (const s of ["203.0.113.9", "198.51.100.7", "SECRET123", "Mozilla", "claudebot@anthropic.com"]) expect(dump).not.toContain(s);
  });

  it("logs md-requests (with bot when known) and search engines", async () => {
    const h = host();
    mockOrigin({ "/a": MARKETING, "/b": MARKETING });
    await call(get(`${h}/a.md`, { "user-agent": "curl/8.5.0" }));
    await call(get(`${h}/b`, { "user-agent": UA.googlebot }));
    await call(get(`${h}/b`, { "user-agent": UA.claudebot, accept: "text/markdown" }));
    const r = await rows();
    expect(r.map((x) => [x.kind, x.bot, x.path, x.served])).toEqual([
      ["md-request", null, "/a.md", "twin"],
      ["search-engine", "Googlebot", "/b", "passthrough"],
      ["md-request", "ClaudeBot", "/b", "twin"],
    ]);
  });

  it("logs bots hitting missing pages", async () => {
    const h = host();
    mockOrigin({});
    await call(get(`${h}/old-page`, { "user-agent": UA.gptbot }));
    expect((await rows()).map((r) => [r.path, r.status])).toEqual([["/old-page", 404]]);
  });

  it("logs bot hits on llms.txt", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    await (await call(get(`${h}/llms.txt`, { "user-agent": UA.chatgptUser }))).text();
    const [r] = await rows();
    expect(r).toMatchObject({ kind: "ai-bot", bot: "ChatGPT-User", category: "on-demand", path: "/llms.txt", served: "llms" });
  });

  it("does not log bots fetching assets", async () => {
    const h = host();
    mockOrigin({ "/app.css": new Response("body{}", { headers: { "content-type": "text/css" } }) });
    await call(get(`${h}/app.css`, { "user-agent": UA.gptbot }));
    await call(get(`${h}/app.css`, { "user-agent": UA.googlebot }));
    await call(get(`${h}/favicon.ico`, { "user-agent": UA.gptbot })); // HTML 404 page for an asset path
    expect(await rows()).toEqual([]);
  });

  it("humans: nothing by default; one daily aggregate row with LOG_HUMANS=true", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    await call(get(`${h}/`, { "user-agent": UA.chrome }));
    expect(await rows()).toEqual([]);
    expect((await E.DB.prepare("SELECT * FROM human_daily").all()).results).toEqual([]);
    for (let i = 0; i < 3; i++) await call(get(`${h}/`, { "user-agent": UA.chrome }), { LOG_HUMANS: "true" });
    expect(await rows()).toEqual([]);
    const days = (await E.DB.prepare("SELECT * FROM human_daily").all<{ day: string; hits: number }>()).results;
    expect(days).toEqual([{ day: new Date().toISOString().slice(0, 10), hits: 3 }]);
  });

  it("a broken database never affects the response", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { prepare: () => { throw new Error("D1 down"); } } as unknown as D1Database;
    const res = await call(get(`${h}/`, { "user-agent": UA.gptbot }), { DB: broken });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-twinpage")).toBe("twin");
    const res2 = await call(get(`${h}/`, { "user-agent": UA.chrome }), { DB: undefined });
    expect(await res2.text()).toBe(MARKETING);
  });

  it("logHit is a no-op without a DB binding", async () => {
    const req = get("https://x.com/", { "user-agent": UA.gptbot });
    await expect(logHit({}, config({}), { request: req, cls: classify(req), response: new Response("x"), served: "twin" })).resolves.toBeUndefined();
  });
});

describe("retention", () => {
  it(`sweep deletes rows older than ${RETENTION_DAYS} days`, async () => {
    const now = Date.UTC(2026, 11, 1);
    const day = 86_400_000;
    for (const age of [1, 89, 91, 200]) {
      await E.DB.prepare("INSERT INTO hits (ts, kind, path) VALUES (?1, 'ai-bot', ?2)").bind(now - age * day, `/age-${age}`).run();
    }
    await E.DB.prepare("INSERT INTO human_daily (day, hits) VALUES ('2026-01-01', 5), ('2026-11-30', 2)").run();
    expect(await sweep(E, now)).toEqual({ hits: 2, humanDays: 1 });
    expect((await rows()).map((r) => r.path)).toEqual(["/age-1", "/age-89"]);
  });

  it("the scheduled handler runs the sweep", async () => {
    await E.DB.prepare("INSERT INTO hits (ts, kind, path) VALUES (1, 'ai-bot', '/ancient')").run();
    const ctx = createExecutionContext();
    vi.spyOn(console, "log").mockImplementation(() => {});
    await worker.scheduled(createScheduledController({ scheduledTime: Date.now(), cron: "17 3 * * *" }), E, ctx);
    await waitOnExecutionContext(ctx);
    expect(await rows()).toEqual([]);
  });
});

import { PROBE_PATH } from "../src/log";
describe("scanner probes are not logged", () => {
  it("matches secret/config probes but not real pages", () => {
    for (const p of ["/.env", "/wp/.env", "/.env.staging", "/laravel/.env", "/local_settings.py", "/application.yml", "/.github/workflows/deploy.yml", "/.git/config", "/wp-login.php", "/xmlrpc.php", "/backup.sql"])
      expect(PROBE_PATH.test(p), p).toBe(true);
    for (const p of ["/", "/projects", "/articles/website-design-cost", "/robots.txt", "/llms.txt", "/index.md", "/.well-known/security.txt", "/bio"])
      expect(PROBE_PATH.test(p), p).toBe(false);
  });
});
