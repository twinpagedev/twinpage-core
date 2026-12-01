import { describe, it, expect, afterEach } from "vitest";
import { call, host, mockOrigin, UA } from "./helpers";
import { _setRenderer } from "../src/prerender";

// The shipped defaults (test bindings turn the old behaviour on for older tests; clear them here)
const DEFAULTS = { TWIN_MODE: "", ROBOTS_SIGNALS: "", RSL: "", AGENT_ENDPOINT: "", SCHEMA: "" };
const PAGE = `<!doctype html><html><head><title>Acme</title></head><body><main><h1>Acme</h1>${"<p>We design and build fast websites for startups, with clear copy and honest pricing from $1,500.</p>".repeat(4)}</main></body></html>`;
const SHELL = `<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>`;

describe("safe defaults", () => {
  afterEach(() => _setRenderer(undefined));

  it("AI crawlers get the normal page; the twin only when asked for (Accept or .md)", async () => {
    const h = host();
    mockOrigin({ "/": PAGE });
    const bot = await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot } }), DEFAULTS);
    expect(bot.headers.get("content-type")).toMatch(/text\/html/);
    expect(await bot.text()).toContain("<h1>Acme</h1>");
    const asked = await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot, accept: "text/markdown" } }), DEFAULTS);
    expect(asked.headers.get("x-twinpage")).toBe("twin");
    const md = await call(new Request(`${h}/index.md`, { headers: { "user-agent": UA.chrome } }), DEFAULTS);
    expect(md.headers.get("x-twinpage")).toBe("twin");
  });

  it("a JavaScript-only page: AI crawlers get the same page rendered in a browser (HTML, not markdown); people and Google don't", async () => {
    const h = host();
    mockOrigin({ "/": SHELL });
    _setRenderer(async () => PAGE);
    const env = { ...DEFAULTS, PRERENDER: "true", BROWSER: {} as Fetcher };
    const bot = await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot } }), env);
    expect(bot.headers.get("x-twinpage")).toBe("rendered");
    expect(bot.headers.get("content-type")).toMatch(/text\/html/);
    expect(await bot.text()).toContain("honest pricing");
    const google = await call(new Request(`${h}/`, { headers: { "user-agent": UA.googlebot } }), env);
    expect(await google.text()).toContain('<div id="root">');
    const person = await call(new Request(`${h}/`, { headers: { "user-agent": UA.chrome } }), env);
    expect(await person.text()).toContain('<div id="root">');
  });

  it("additions are off: no Content-Signal or RSL in robots.txt, no agent endpoint, no injected JSON-LD", async () => {
    const h = host();
    mockOrigin({ "/": PAGE, "/robots.txt": new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } }) });
    const robots = await (await call(new Request(`${h}/robots.txt`), DEFAULTS)).text();
    expect(robots).not.toMatch(/content-signal/i);
    expect(robots).not.toMatch(/^license:/im);
    expect((await call(new Request(`${h}/.well-known/mcp.json`), DEFAULTS)).headers.get("content-type") ?? "").not.toMatch(/json/);
    const html = await (await call(new Request(`${h}/`, { headers: { "user-agent": UA.chrome } }), DEFAULTS)).text();
    expect(html).not.toContain("application/ld+json");
  });
});
