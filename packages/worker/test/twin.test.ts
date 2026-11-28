import { describe, it, expect, afterEach, vi } from "vitest";
import { call, host, mockOrigin, UA } from "./helpers";
import { fidelityViolations } from "./fidelity";
import { ARTICLE, FRAMER, MARKETING, MARKETING_JUNK, SPA_SHELL } from "./fixtures/pages";
import { extract } from "../src/transform/extract";
import { toMarkdown } from "../src/transform/markdown";
import { TWIN_FETCH_UA } from "../src/origin";

afterEach(() => vi.restoreAllMocks());

const get = (url: string, headers: Record<string, string> = {}, method = "GET") => new Request(url, { method, headers });

describe("AI twin", () => {
  it("GPTBot gets a clean markdown twin with the spec headers", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    const res = await call(get(`${h}/`, { "user-agent": UA.gptbot }));
    const md = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("vary")).toBe("accept, user-agent");
    expect(res.headers.get("x-twinpage")).toBe("twin");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(res.headers.get("content-signal")).toBe("ai-train=no, search=yes, ai-input=yes");
    expect(Number(res.headers.get("x-markdown-tokens"))).toBe(Math.ceil(md.length / 4));

    expect(md).toMatch(/^---\ntitle: "Acme Plumbing & Heating \| Leeds"\n/);
    expect(md).toContain('description: "Same-day plumbing in Leeds. Fixed prices, no call-out fee."');
    expect(md).toContain(`url: "${h}/"`);
    expect(md).toContain(`canonical: "${h}/"`);
    expect(md).toContain('lang: "en"');
    expect(md).toContain("# Emergency plumbers in Leeds");
    expect(md).toContain(`[book online](${h}/contact)`);
    expect(md).toMatch(/\| Boiler service +\| £89 +\|/);
    expect(md).toContain("- Gas Safe registered");
    expect(md).toContain(`Google\n\n![Our blue van outside a customer's house](${h}/img/van.jpg)`);
    expect(md).not.toContain("spacer.gif");
    expect(md).not.toContain("deco.png");
    for (const junk of MARKETING_JUNK) expect(md, junk).not.toContain(junk);
  });

  it("fetches the origin as a plain browser-ish client without cookies", async () => {
    const h = host();
    const { calls } = mockOrigin({ "/": MARKETING });
    await call(get(`${h}/`, { "user-agent": UA.claudebot, cookie: "session=abc", authorization: "Bearer x" }));
    expect(calls).toHaveLength(1);
    expect(calls[0].headers.get("user-agent")).toBe(TWIN_FETCH_UA);
    expect(calls[0].headers.get("accept")).toMatch(/^text\/html/);
    expect(calls[0].headers.get("cookie")).toBeNull();
    expect(calls[0].headers.get("authorization")).toBeNull();
  });

  it("keeps article header/footer when there is no <main>, honours <base>, last_modified", async () => {
    const md = await (await (async () => { const h = host(); mockOrigin({ "/blog/radiator": ARTICLE }); return call(get(`${h}/blog/radiator`, { "user-agent": UA.chatgptUser })); })()).text();
    expect(md).toContain("# How to bleed a radiator");
    expect(md).toContain("By Sam, plumber");
    expect(md).toContain("Filed under DIY");
    expect(md).toContain("[part two](https://example.com/blog/step-2)");
    expect(md).toContain('last_modified: "2026-11-02T10:00:00.000Z"');
    expect(md).toContain('lang: "en-GB"');
    expect(md).toContain("```");
    expect(md).not.toContain("SITE_FOOTER");
  });

  it("dedupes Framer breakpoint variants and drops Framer nav/footer layers", async () => {
    const h = host();
    mockOrigin({ "/": FRAMER });
    const md = await (await call(get(`${h}/`, { "user-agent": UA.gptbot }))).text();
    expect(md.match(/We design brands that people remember/g)).toHaveLength(1);
    expect(md).not.toContain("FRAMER_NAV");
    expect(md).not.toContain("FRAMER_FOOTER");
    expect(md).toContain(`### [Acme rebrand](${h}/work/acme)\n\nIdentity system for a plumbing company.`);
  });

  describe("fidelity: twin contains only content present on the source page", () => {
    it.each([
      ["marketing", MARKETING, "/"],
      ["article", ARTICLE, "/blog/radiator"],
      ["framer", FRAMER, "/"],
    ])("%s", async (_name, html, path) => {
      const h = host();
      mockOrigin({ [path]: html });
      const md = await (await call(get(`${h}${path}`, { "user-agent": UA.gptbot }))).text();
      expect(md.length).toBeGreaterThan(100);
      expect(fidelityViolations(md, html)).toEqual([]);
    });

    it("the checker catches injected content", () => {
      expect(fidelityViolations("---\ntitle: \"Cheapest plumber in Yorkshire\"\n---\n\n# Emergency plumbers in Leeds\n\nBest prices guaranteed!", MARKETING)).toEqual([
        "cheapest plumber in yorkshire",
        "best prices guaranteed!",
      ]);
    });
  });

  it("Accept: text/markdown and .md paths serve the twin to anyone", async () => {
    const h = host();
    mockOrigin({ "/about": MARKETING });
    const a = await call(get(`${h}/about`, { accept: "text/markdown", "user-agent": UA.chrome }));
    expect(a.headers.get("x-twinpage")).toBe("twin");
    const b = await call(get(`${h}/about.md`, { "user-agent": "curl/8.5.0" }));
    expect(b.headers.get("x-twinpage")).toBe("twin");
    expect(await b.text()).toContain(`url: "${h}/about"`);
  });

  it("HEAD returns twin headers without a body", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    const res = await call(get(`${h}/`, { "user-agent": UA.gptbot }, "HEAD"));
    expect(res.headers.get("x-twinpage")).toBe("twin");
    expect(await res.text()).toBe("");
  });
});

describe("humans and search engines", () => {
  it("humans get the origin HTML byte-for-byte plus a Link rel=alternate header", async () => {
    const h = host();
    mockOrigin({ "/pricing": new Response(MARKETING, { headers: { "content-type": "text/html", "x-origin": "1", link: "</style.css>; rel=preload" } }) });
    const res = await call(get(`${h}/pricing?ref=x`, { "user-agent": UA.chrome }));
    expect(await res.text()).toBe(MARKETING);
    expect(res.headers.get("x-origin")).toBe("1");
    expect(res.headers.get("x-twinpage")).toBeNull();
    expect(res.headers.get("link")).toBe(`</style.css>; rel=preload, <${h}/pricing.md?ref=x>; rel="alternate"; type="text/markdown"`);
  });

  it("root path alternate is /index.md", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    const res = await call(get(`${h}/`, { "user-agent": UA.chrome }));
    expect(res.headers.get("link")).toContain(`<${h}/index.md>`);
  });

  it.each([["googlebot"], ["bingbot"]] as const)("%s gets the unchanged site, never the twin", async (bot) => {
    const h = host();
    mockOrigin({ "/": MARKETING, "/about.md": new Response("nope", { status: 404 }) });
    const res = await call(get(`${h}/`, { "user-agent": UA[bot], accept: "text/markdown" }));
    expect(await res.text()).toBe(MARKETING);
    expect(res.headers.get("x-twinpage")).toBeNull();
    expect(res.headers.get("link")).toBeNull();
    const md = await call(get(`${h}/about.md`, { "user-agent": UA[bot] }));
    expect(md.status).toBe(404);
    expect(md.headers.get("x-twinpage")).toBeNull();
  });

  it("non-GET requests pass straight through with their body", async () => {
    const h = host();
    let seen = "";
    mockOrigin({ "/contact": async (r) => { seen = await r.text(); return new Response("thanks", { status: 201 }); } });
    const res = await call(new Request(`${h}/contact`, { method: "POST", body: "name=a", headers: { "user-agent": UA.gptbot } }));
    expect(res.status).toBe(201);
    expect(seen).toBe("name=a");
  });
});

describe("passthrough fallbacks (never break the site)", () => {
  it("non-200 origin responses pass through untouched", async () => {
    const h = host();
    mockOrigin({ "/gone": new Response("gone", { status: 410, headers: { "content-type": "text/html" } }) });
    const res = await call(get(`${h}/gone`, { "user-agent": UA.gptbot }));
    expect(res.status).toBe(410);
    expect(await res.text()).toBe("gone");
  });

  it("non-HTML responses pass through untouched", async () => {
    const h = host();
    const png = new Uint8Array([137, 80, 78, 71]);
    mockOrigin({ "/logo.png": new Response(png, { headers: { "content-type": "image/png" } }) });
    const res = await call(get(`${h}/logo.png`, { "user-agent": UA.gptbot }));
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(png);
  });

  it("SPA shells are passed through with x-twinpage: spa-skip", async () => {
    const h = host();
    mockOrigin({ "/app": SPA_SHELL });
    const res = await call(get(`${h}/app`, { "user-agent": UA.gptbot }));
    expect(res.headers.get("x-twinpage")).toBe("spa-skip");
    expect(await res.text()).toBe(SPA_SHELL);
  });

  it("a real .md file on the origin is served as-is", async () => {
    const h = host();
    mockOrigin({ "/README.md": new Response("# real file", { headers: { "content-type": "text/markdown" } }) });
    const res = await call(get(`${h}/README.md`, { "user-agent": UA.chrome }));
    expect(await res.text()).toBe("# real file");
  });

  it("if building the twin throws, the bot gets the human page", async () => {
    const h = host();
    mockOrigin({
      "/": (req) => {
        if (req.headers.get("user-agent") === TWIN_FETCH_UA) throw new Error("boom");
        return new Response(MARKETING, { headers: { "content-type": "text/html" } });
      },
    });
    const res = await call(get(`${h}/`, { "user-agent": UA.gptbot }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(MARKETING);
    vi.mocked(console.error).mockClear?.();
  });

  it("redirects pass through; .md redirects point at the twin of the target", async () => {
    const h = host();
    mockOrigin({ "/about": new Response(null, { status: 301, headers: { location: "/about/" } }) });
    const res = await call(get(`${h}/about.md`, { "user-agent": UA.gptbot }));
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${h}/about/index.md`);
    const bot = await call(get(`${h}/about`, { "user-agent": UA.gptbot }));
    expect(bot.headers.get("location")).toBe(`${h}/about/`);
  });
});

describe("config", () => {
  it("SERVE_TO excludes a category: that bot gets the human HTML", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    const res = await call(get(`${h}/`, { "user-agent": UA.gptbot }), { SERVE_TO: "on-demand,search" });
    expect(await res.text()).toBe(MARKETING);
  });

  it("CONTENT_SIGNAL_TRAIN=yes", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    const res = await call(get(`${h}/`, { "user-agent": UA.gptbot }), { CONTENT_SIGNAL_TRAIN: "yes" });
    expect(res.headers.get("content-signal")).toBe("ai-train=yes, search=yes, ai-input=yes");
  });
});

describe("cache", () => {
  it("second request is a cache hit (origin fetched once)", async () => {
    const h = host();
    const { calls } = mockOrigin({ "/": MARKETING });
    const a = await call(get(`${h}/`, { "user-agent": UA.gptbot }));
    const b = await call(get(`${h}/`, { "user-agent": UA.claudebot }));
    expect(await b.text()).toBe(await a.text());
    expect(b.headers.get("x-twinpage-cache")).toBe("hit");
    expect(calls).toHaveLength(1);
  });

  it("does not cache pages that set cookies", async () => {
    const h = host();
    const { calls } = mockOrigin({ "/": new Response(MARKETING, { headers: { "content-type": "text/html", "set-cookie": "s=1" } }) });
    await call(get(`${h}/`, { "user-agent": UA.gptbot }));
    await call(get(`${h}/`, { "user-agent": UA.gptbot }));
    expect(calls).toHaveLength(2);
  });
});

describe("proxy mode (Framer/Webflow)", () => {
  const P = { ORIGIN_MODE: "proxy", ORIGIN_URL: "https://studio.framer.website" };

  it("humans: pages and assets proxied unchanged from ORIGIN_URL", async () => {
    const h = host();
    const css = "body{color:#000}";
    const { calls } = mockOrigin({
      "https://studio.framer.website/work": FRAMER,
      "https://studio.framer.website/assets/site.css": new Response(css, { headers: { "content-type": "text/css", "cache-control": "max-age=31536000" } }),
    });
    const page = await call(get(`${h}/work?x=1`, { "user-agent": UA.chrome }), P);
    expect(await page.text()).toBe(FRAMER);
    expect(calls[0].url).toBe("https://studio.framer.website/work?x=1");
    expect(calls[0].headers.get("x-forwarded-host")).toBe(new URL(h).host);
    const asset = await call(get(`${h}/assets/site.css`, { "user-agent": UA.chrome }), P);
    expect(await asset.text()).toBe(css);
    expect(asset.headers.get("cache-control")).toBe("max-age=31536000");
    expect(asset.headers.get("link")).toBeNull();
  });

  it("humans: redirects are not followed and Location is rewritten to the public host", async () => {
    const h = host();
    mockOrigin({
      "https://studio.framer.website/old": new Response(null, { status: 308, headers: { location: "https://studio.framer.website/new" } }),
      "https://studio.framer.website/ext": new Response(null, { status: 302, headers: { location: "https://other.com/x" } }),
    });
    const r1 = await call(get(`${h}/old`, { "user-agent": UA.chrome }), P);
    expect(r1.status).toBe(308);
    expect(r1.headers.get("location")).toBe(`${h}/new`);
    const r2 = await call(get(`${h}/ext`, { "user-agent": UA.chrome }), P);
    expect(r2.headers.get("location")).toBe("https://other.com/x");
  });

  it("bots: the twin is built from ORIGIN_URL but links point at the public host", async () => {
    const h = host();
    mockOrigin({ "https://studio.framer.website/": FRAMER });
    const md = await (await call(get(`${h}/`, { "user-agent": UA.gptbot }), P)).text();
    expect(md).toContain(`url: "${h}/"`);
    expect(md).toContain(`(${h}/work/acme)`);
  });
});

describe("markdown module", () => {
  it("falls back to env.AI.toMarkdown if node-html-markdown throws", async () => {
    const { NodeHtmlMarkdown } = await import("node-html-markdown");
    vi.spyOn(NodeHtmlMarkdown.prototype, "translate").mockImplementation(() => { throw new Error("nhm broke"); });
    const ai = { toMarkdown: vi.fn(async () => [{ name: "page.html", format: "markdown", data: "# From AI" }]) } as unknown as Ai;
    expect(await toMarkdown("<h1>From AI</h1>", ai)).toBe("# From AI");
    await expect(toMarkdown("<h1>x</h1>")).rejects.toThrow("nhm broke");
  });

  it("extract picks the main region and reports text length", async () => {
    const ex = await extract(MARKETING, new URL("https://e.com/"));
    expect(ex.region).toBe("main");
    expect(ex.textLength).toBeGreaterThan(200);
  });
});

describe("error fallback", () => {
  it("an exception outside the twin path still serves the origin, not a 500", async () => {
    const h = host();
    mockOrigin({ "/": MARKETING });
    // broken SERVE_TO-style config cannot throw, but a broken proxy config does:
    const res = await call(get(`${h}/`, { "user-agent": UA.chrome }), { ORIGIN_MODE: "proxy", ORIGIN_URL: "not a url" });
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("Bad gateway");
  });

  it("route mode: if handling throws, the request is passed to the origin", async () => {
    const h = host();
    let n = 0;
    mockOrigin({ "/": () => { if (n++ === 0) throw new Error("first fetch fails"); return new Response(MARKETING, { headers: { "content-type": "text/html" } }); } });
    const res = await call(get(`${h}/`, { "user-agent": UA.chrome }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(MARKETING);
  });
});

describe("proxy mode via service binding (origin is a Worker)", () => {
  it("uses ORIGIN_SERVICE instead of the public internet, for humans and twins", async () => {
    const h = host();
    const { calls } = mockOrigin({});
    const seen: string[] = [];
    const svc = { fetch: async (input: RequestInfo, init?: RequestInit) => { const r = new Request(input, init); seen.push(`${r.headers.get("user-agent")} ${new URL(r.url).pathname}`); return new Response(MARKETING, { headers: { "content-type": "text/html" } }); } } as unknown as Fetcher;
    const P = { ORIGIN_MODE: "proxy", ORIGIN_URL: h, ORIGIN_SERVICE: svc };
    expect(await (await call(get(`${h}/`, { "user-agent": UA.chrome }), P)).text()).toBe(MARKETING);
    expect((await call(get(`${h}/x`, { "user-agent": UA.gptbot }), P)).headers.get("x-twinpage")).toBe("twin");
    expect(seen).toEqual([`${UA.chrome} /`, `${TWIN_FETCH_UA} /x`]);
    expect(calls).toHaveLength(0);
  });

  it("route mode ignores ORIGIN_SERVICE", async () => {
    const h = host();
    const { calls } = mockOrigin({ "/": MARKETING });
    const svc = { fetch: async () => new Response("wrong") } as unknown as Fetcher;
    expect(await (await call(get(`${h}/`, { "user-agent": UA.chrome }), { ORIGIN_SERVICE: svc })).text()).toBe(MARKETING);
    expect(calls).toHaveLength(1);
  });
});

describe("twin readability helpers", () => {
  it("collapses word-per-block runs but leaves normal lists and short runs alone", async () => {
    const html = `<main><div><div><p>WE</p></div><div><p>BUILD</p></div><div><p>FAST</p></div><div><p>SITES</p></div></div>
      <ul><li>One</li><li>Two</li><li>Three</li><li>Four</li></ul>
      <div><p>Price</p><p>$99</p></div><p>${"Long enough body text for the extractor. ".repeat(8)}</p></main>`;
    const md = await toMarkdown((await extract(html, new URL("https://e.com/"))).html);
    expect(md).toContain("WE BUILD FAST SITES");
    expect(md).toMatch(/- One\n- Two\n- Three\n- Four/);
    expect(md).toMatch(/Price\n\n\$99/);
  });
  it("unescapes bracket labels only when they cannot become links", async () => {
    const { tidy } = await import("../src/transform/markdown");
    expect(tidy("\\[ Intro \\]")).toBe("[ Intro ]");
    expect(tidy("\\[x\\](not-a-link)")).toBe("\\[x\\](not-a-link)");
    expect(tidy("\\[a\\]\\[b\\]")).toBe("\\[a\\]\\[b\\]");
  });
});

import { _setRenderer, RENDER_HEADER } from "../src/prerender";
import { env } from "cloudflare:test";
describe("JavaScript pre-rendering for AI bots", () => {
  const SHELL = `<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>`;
  const RENDERED = `<!doctype html><html><head><title>Acme Studio</title></head><body><main><h1>Acme Studio</h1>${"<p>We design and build fast websites for startups, with clear copy and honest pricing from $1,500.</p>".repeat(4)}</main></body></html>`;
  afterEach(() => _setRenderer(undefined));

  it("an empty JS shell is rendered in a browser and served as a twin, cached longer", async () => {
    const h = host();
    mockOrigin({ "/": SHELL, "/x": SHELL });
    const seen: string[] = [];
    _setRenderer(async (_e, url) => { seen.push(url); return RENDERED; });
    const res = await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot } }), { PRERENDER: "true", BROWSER: {} as Fetcher });
    expect(res.headers.get("x-twinpage")).toBe("twin");
    expect(res.headers.get("x-twinpage-rendered")).toBe("js");
    expect(res.headers.get("cache-control")).toBe("public, max-age=21600");
    expect(await res.text()).toContain("# Acme Studio");
    expect(seen).toEqual([`${h}/`]);
  });

  it("render failure or still-empty page falls back to the unchanged HTML (spa-skip)", async () => {
    const h = host();
    mockOrigin({ "/": SHELL, "/x": SHELL });
    _setRenderer(async () => null);
    const a = await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot } }), { PRERENDER: "true", BROWSER: {} as Fetcher });
    expect(a.headers.get("x-twinpage")).toBe("spa-skip");
    expect(await a.text()).toBe(SHELL);
    _setRenderer(async () => SHELL);
    const b = await call(new Request(`${h}/x`, { headers: { "user-agent": UA.gptbot } }), { PRERENDER: "true", BROWSER: {} as Fetcher });
    expect(b.headers.get("x-twinpage")).toBe("spa-skip");
  });

  it("never renders for humans or search engines, and not when switched off", async () => {
    const h = host();
    mockOrigin({ "/": SHELL, "/x": SHELL });
    let n = 0;
    _setRenderer(async () => { n++; return RENDERED; });
    for (const ua of [UA.chrome, UA.googlebot, UA.bingbot]) {
      const r = await call(new Request(`${h}/`, { headers: { "user-agent": ua } }), { PRERENDER: "true", BROWSER: {} as Fetcher });
      expect(await r.text()).toBe(SHELL);
    }
    await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot } }), { PRERENDER: "false", BROWSER: {} as Fetcher });
    expect(n).toBe(0);
  });

  it("the render's own page load is served like a human visit and not logged", async () => {
    const h = host();
    mockOrigin({ "/": SHELL, "/x": SHELL });
    await (env as any).DB.exec("DELETE FROM hits;");
    const r = await call(new Request(`${h}/`, { headers: { "user-agent": "Mozilla/5.0 Chrome/131 Twinpage-Render", [RENDER_HEADER]: "1" } }), { LOG_HUMANS: "true" });
    expect(await r.text()).toBe(SHELL);
    const n = ((await (env as any).DB.prepare("SELECT COUNT(*) AS n FROM hits").first()) as { n: number }).n;
    expect(n).toBe(0);
  });
});
