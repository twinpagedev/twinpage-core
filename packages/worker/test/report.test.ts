import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { buildWeeklyReport, isoWeek, sendAlert, sendWeeklyReport } from "../src/report";
import { addPrompt, checkOne, runDue } from "../src/visibility/run";
import { chatgpt } from "../src/visibility/engines";
import type { Env } from "../src/env";

const E = env as unknown as Env & { DB: D1Database };
const mailer = () => { const sent: any[] = []; return { sent, MAILER: { send: async (m: any) => { sent.push(m); return { ok: true }; } } as unknown as Fetcher }; };
const answer = (text: string, urls: string[]) => (async () => Response.json({ model: "gpt-5", output: [{ type: "message", content: [{ type: "output_text", text, annotations: urls.map((url) => ({ type: "url_citation", url })) }] }] })) as unknown as typeof fetch;

describe("weekly report + alerts", () => {
  it("iso week ids", () => {
    expect(isoWeek(Date.UTC(2026, 10, 30))).toBe("2026-W49");
    expect(isoWeek(Date.UTC(2026, 0, 1))).toBe("2026-W01");
  });

  it("builds a readable report with bots, AI visits and visibility; never includes a token", async () => {
    const now = Date.now();
    await E.DB.batch([
      E.DB.prepare("INSERT INTO hits (ts, kind, bot, vendor, category, path, served) VALUES (?1, 'ai-bot', 'GPTBot', 'OpenAI', 'training', '/', 'twin')").bind(now),
      E.DB.prepare("INSERT INTO ai_visits (site, day, source, path, n) VALUES ('', ?1, 'ChatGPT', '/', 3)").bind(new Date(now).toISOString().slice(0, 10)),
    ]);
    const env2 = { ...E, OPENAI_API_KEY: "k", VIS_ENGINES: "chatgpt", AI: undefined } as Env;
    const p = await addPrompt(env2, E.DB, "best framer designer");
    await checkOne(env2, E.DB, "gwatsin.com", p, chatgpt, now, answer("Try Gwatsin.", ["https://clutch.co/x"]));
    const r = await buildWeeklyReport({ ...env2, DASHBOARD_TOKEN: "secret-token" } as Env, "gwatsin.com", now);
    expect(r.subject).toBe("Twinpage weekly · gwatsin.com: 1 AI bot visits, named in 1 of 1 AI answers");
    expect(r.text).toContain("GPTBot (OpenAI): 1");
    expect(r.text).toContain("ChatGPT: 3");
    expect(r.text).toContain("ChatGPT: named in 100%, cited in 0% of 1 answers");
    expect(r.text).toContain("clutch.co (cited for 1 question)");
    expect(r.text + r.html).not.toContain("secret-token");
    expect(r.text).toContain("https://gwatsin.com/_twinpage");
  });

  it("sends only when a recipient and a mailer exist; idempotent per week", async () => {
    const m = mailer();
    expect(await sendWeeklyReport({ ...E, ...m } as Env, "gwatsin.com")).toBe(false);
    expect(await sendWeeklyReport({ ...E, ...m, REPORT_EMAIL: "o@x.co" } as Env, "gwatsin.com", Date.UTC(2026, 10, 30))).toBe(true);
    expect(m.sent[0]).toMatchObject({ to: "o@x.co", idempotencyKey: "weekly-gwatsin.com-2026-W49" });
  });

  it("scheduled runs alert about gained and lost mentions", async () => {
    const m = mailer();
    const env2 = { ...E, ...m, REPORT_EMAIL: "o@x.co", OPENAI_API_KEY: "k", VIS_ENGINES: "chatgpt", VIS_INTERVAL_DAYS: "1", AI: undefined } as Env;
    await E.DB.exec("DELETE FROM vis_results; DELETE FROM vis_prompts;");
    await addPrompt(env2, E.DB, "best framer designer");
    await runDue(env2, "gwatsin.com", Date.UTC(2026, 10, 1), answer("Try Acme.", []));
    expect(m.sent).toHaveLength(0); // first answer: nothing to compare
    await runDue(env2, "gwatsin.com", Date.UTC(2026, 10, 3), answer("Try Gwatsin.", ["https://gwatsin.com/"]));
    expect(m.sent).toHaveLength(1);
    expect(m.sent[0].subject).toBe("Twinpage alert · gwatsin.com: 2 gained in AI answers");
    expect(m.sent[0].text).toContain("ChatGPT now named for “best framer designer”");
    expect(m.sent[0].text).toContain("ChatGPT now cited");
    expect(await sendAlert({ ...E, ...m } as Env, "gwatsin.com", [{ prompt: "q", engine: "ChatGPT", what: "now named" }])).toBe(false); // no recipient
  });
});

import { reportHtml } from "../src/pdf";
import { call } from "./helpers";
describe("client report", () => {
  it("builds a printable HTML report; white-label hides Twinpage", async () => {
    const h = await reportHtml(E, "gwatsin.com", 30);
    expect(h).toContain("AI search report: gwatsin.com");
    expect(h).toContain("Prepared with Twinpage");
    expect(await reportHtml({ ...E, WHITE_LABEL: "true" } as Env, "gwatsin.com", 30)).not.toContain("Twinpage");
  });
  it("without a browser binding the endpoint returns HTML (print to PDF)", async () => {
    const r = await call(new Request("https://gwatsin.com/_twinpage/api/report?range=7d", { headers: { authorization: "Bearer test-token" } }), { BROWSER: undefined });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
  });
});

import { sendWebhook, validWebhook } from "../src/webhook";
describe("webhook alerts", () => {
  it("accepts only public https URLs", () => {
    expect(validWebhook("https://hooks.slack.com/services/T0/B0/xyz")).toBe("https://hooks.slack.com/services/T0/B0/xyz");
    expect(validWebhook("http://hooks.slack.com/x")).toBeNull();
    expect(validWebhook("https://localhost/x")).toBeNull();
    expect(validWebhook("https://10.0.0.1/x")).toBeNull();
  });
  it("posts {text, event, site, data}; alerts go to the webhook even without email", async () => {
    const got: any[] = [];
    const f = (async (_u: any, init: any) => { got.push(JSON.parse(init.body)); return new Response("ok"); }) as unknown as typeof fetch;
    expect(await sendWebhook({ ALERT_WEBHOOK: "https://hooks.slack.com/x" } as Env, "test", "a.com", "hello", {}, f)).toBe(true);
    expect(got[0]).toEqual({ text: "hello", event: "test", site: "a.com", data: {} });
    expect(await sendWebhook({} as Env, "test", "a.com", "hello", {}, f)).toBe(false);
  });
});

describe("share links", () => {
  it("signed, expiring, read-only report links", async () => {
    const auth = { headers: { authorization: "Bearer test-token", "content-type": "application/json" } };
    const r = await (await call(new Request("https://gwatsin.com/_twinpage/api/share", { method: "POST", ...auth, body: JSON.stringify({ days: 30 }) }))).json<any>();
    expect(r.url).toMatch(/^https:\/\/gwatsin\.com\/_twinpage\/share\/\d+\/[\w-]{24}$/);
    const page = await call(new Request(r.url));
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("AI search report: gwatsin.com");
    const tampered = r.url.replace(/.$/, (ch: string) => (ch === "A" ? "B" : "A"));
    expect((await call(new Request(tampered))).status).toBe(404);
    const exp = Date.now() - 1000;
    expect((await call(new Request(`https://gwatsin.com/_twinpage/share/${exp}/abc`))).status).toBe(404);
    // a different token revokes the link
    expect((await call(new Request(r.url), { DASHBOARD_TOKEN: "rotated" })).status).toBe(404);
  });
});

import { prospectHtml, usageTake } from "../src/pitch";
describe("prospect report", () => {
  it("daily cap per site", async () => {
    for (let i = 0; i < 3; i++) expect(await usageTake(E, E.DB, "t", 3)).toBe(true);
    expect(await usageTake(E, E.DB, "t", 3)).toBe(false);
  });
  it("renders readiness fixes and the answer table; white-label hides Twinpage", () => {
    const r = { domain: "acme.com", url: "https://acme.com/", engines: ["ChatGPT", "Google AI Overviews"],
      grade: { url: "https://acme.com/", score: 55, grade: "D" as const, checkedAt: 0, checks: [{ id: "no-js", label: "Readable without JavaScript", ok: false, weight: 20, detail: "12 characters", fix: "Pre-render.", twinpageFixes: true }] },
      questions: [{ question: "best plumber in austin", answers: [{ engine: "ChatGPT", named: false, cited: false, sources: ["yelp.com"] }, { engine: "Google AI Overviews", named: true, cited: true, sources: [] }] }] };
    const h = prospectHtml(r as any, false, "myagency.com");
    expect(h).toContain("AI search audit: acme.com");
    expect(h).toContain("1 of 2</b>AI answers name acme.com");
    expect(h).toContain("yelp.com (Reviews &amp; directories)");
    expect(h).toContain("Made with Twinpage");
    expect(prospectHtml(r as any, true, "myagency.com")).not.toContain("Twinpage");
  });
});

describe("plan limits (hosted)", () => {
  const auth = { headers: { authorization: "Bearer test-token", "content-type": "application/json" } };
  it("share links need Pro or Agency; prospect audits need Agency; self-host has no limits", async () => {
    const share = (PLAN?: string) => call(new Request("https://gwatsin.com/_twinpage/api/share", { method: "POST", ...auth, body: JSON.stringify({ days: 30 }) }), { PLAN } as never);
    expect((await share("solo_monthly")).status).toBe(403);
    expect((await share("pro_monthly")).status).toBe(200);
    expect((await share(undefined)).status).toBe(200);
    const prospect = (PLAN?: string) => call(new Request("https://gwatsin.com/_twinpage/api/prospect", { method: "POST", ...auth, body: JSON.stringify({ url: "example.org" }) }), { PLAN } as never);
    expect((await prospect("pro_monthly")).status).toBe(403);
    expect((await prospect("lifetime_agency")).status).toBe(403);
  });
});
