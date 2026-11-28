import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { aiReferrer } from "../src/referrals";
import { aiVisits, pageLoop } from "../src/dashboard/api";
import { call, host, mockOrigin, UA } from "./helpers";
import type { Env } from "../src/env";

const E = env as unknown as Env & { DB: D1Database };
const req = (url: string, ref?: string) => new Request(url, { headers: ref ? { referer: ref } : {} });

describe("AI referrals", () => {
  it("detects AI assistants from the referrer or utm_source", () => {
    expect(aiReferrer(req("https://a.com/x", "https://chatgpt.com/"))).toBe("ChatGPT");
    expect(aiReferrer(req("https://a.com/x?utm_source=chatgpt.com"))).toBe("ChatGPT");
    expect(aiReferrer(req("https://a.com/x", "https://www.perplexity.ai/search/abc"))).toBe("Perplexity");
    expect(aiReferrer(req("https://a.com/x", "https://gemini.google.com/app"))).toBe("Gemini");
    expect(aiReferrer(req("https://a.com/x", "https://claude.ai/chat/1"))).toBe("Claude");
    expect(aiReferrer(req("https://a.com/x", "https://copilot.microsoft.com/"))).toBe("Copilot");
    expect(aiReferrer(req("https://a.com/x", "https://www.google.com/"))).toBeNull();
    expect(aiReferrer(req("https://a.com/x", "https://a.com/"))).toBeNull();
    expect(aiReferrer(req("https://a.com/x", "not a url"))).toBeNull();
    expect(aiReferrer(req("https://a.com/x"))).toBeNull();
  });

  it("counts human page visits from AI as daily totals (even with LOG_HUMANS off), not assets or bots", async () => {
    const h = host();
    mockOrigin({ "/pricing": "<html><body><h1>Pricing</h1></body></html>", "/logo.png": new Response("x", { headers: { "content-type": "image/png" } }) });
    const visit = (path: string, headers: Record<string, string>) => call(new Request(`${h}${path}`, { headers: { "user-agent": UA.chrome, ...headers } }));
    await visit("/pricing", { referer: "https://chatgpt.com/" });
    await visit("/pricing?utm_source=chatgpt.com", {});
    await visit("/pricing", { referer: "https://www.perplexity.ai/" });
    await visit("/pricing", { referer: "https://www.google.com/" });
    await visit("/logo.png", { referer: "https://chatgpt.com/" });
    await call(new Request(`${h}/pricing`, { headers: { "user-agent": UA.gptbot, referer: "https://chatgpt.com/" } }));
    const rows = (await E.DB.prepare("SELECT source, path, n FROM ai_visits ORDER BY source").all()).results;
    expect(rows).toEqual([{ source: "ChatGPT", path: "/pricing", n: 2 }, { source: "Perplexity", path: "/pricing", n: 1 }]);
    const v = await aiVisits(E, 30);
    expect(v.total).toBe(3);
    expect(v.bySource[0]).toEqual({ source: "ChatGPT", visits: 2 });
    expect(v.byPage[0]).toMatchObject({ path: "/pricing", visits: 3 });
    // no human_daily rows when LOG_HUMANS is off
    expect((await E.DB.prepare("SELECT COUNT(*) AS n FROM human_daily").first<{ n: number }>())!.n).toBe(0);
  });

  it("the loop joins bot reads, citations in the latest answers, and AI visits per page", async () => {
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    await E.DB.exec("DELETE FROM ai_visits; DELETE FROM hits; DELETE FROM vis_results; DELETE FROM vis_prompts;");
    await E.DB.batch([
      E.DB.prepare("INSERT INTO hits (ts, kind, bot, path, served) VALUES (?1, 'ai-bot', 'GPTBot', '/pricing.md', 'twin')").bind(now),
      E.DB.prepare("INSERT INTO hits (ts, kind, bot, path, served) VALUES (?1, 'ai-bot', 'ClaudeBot', '/pricing', 'twin')").bind(now),
      E.DB.prepare("INSERT INTO ai_visits (site, day, source, path, n) VALUES ('', ?1, 'ChatGPT', '/pricing', 4)").bind(day),
      E.DB.prepare("INSERT INTO vis_prompts (id, site, prompt, active, created_at) VALUES (1, NULL, 'q', 1, 0)"),
      E.DB.prepare("INSERT INTO vis_results (site, prompt_id, engine, ts, mentioned, cited, sources) VALUES (NULL, 1, 'chatgpt', ?1, 1, 1, ?2)").bind(now, JSON.stringify(["https://www.gwatsin.com/pricing/", "https://other.com/x"])),
      E.DB.prepare("INSERT INTO vis_results (site, prompt_id, engine, ts, mentioned, cited, sources) VALUES (NULL, 1, 'perplexity', ?1, 0, 1, ?2)").bind(now, JSON.stringify(["https://gwatsin.com/work"])),
    ]);
    const rows = await pageLoop(E, 30, "gwatsin.com");
    expect(rows[0]).toEqual({ path: "/pricing", botReads: 2, bots: 2, cited: 1, citedBy: ["chatgpt"], aiVisits: 4 });
    expect(rows.find((r) => r.path === "/work")).toMatchObject({ cited: 1, citedBy: ["perplexity"], aiVisits: 0 });
  });
});
