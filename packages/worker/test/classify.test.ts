import { describe, it, expect } from "vitest";
import { classify, acceptsMarkdown, stripMd, twinPath, parseServeTo, wantsRendered, wantsTwin } from "../src/classify";
import { AI_BOTS } from "../src/bots";

const req = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://example.com${path}`, { headers });

const UA = {
  chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  googlebotSmartphone: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  bingbot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36",
  gptbot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  chatgptUser: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  claudebot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  perplexityBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  perplexityUser: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
  applebot: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
  duckassist: "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)",
  duckduckbot: "DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)",
};

describe("classify", () => {
  it("humans get human", () => {
    expect(classify(req("/", { "user-agent": UA.chrome, accept: "text/html,application/xhtml+xml,*/*;q=0.8" })).kind).toBe("human");
  });

  it.each([
    ["gptbot", "GPTBot", "training", "OpenAI"],
    ["chatgptUser", "ChatGPT-User", "on-demand", "OpenAI"],
    ["claudebot", "ClaudeBot", "training", "Anthropic"],
    ["perplexityBot", "PerplexityBot", "search", "Perplexity"],
    ["perplexityUser", "Perplexity-User", "on-demand", "Perplexity"],
    ["duckassist", "DuckAssistBot", "on-demand", "DuckDuckGo"],
  ] as const)("detects %s", (key, name, category, vendor) => {
    const c = classify(req("/", { "user-agent": UA[key] }));
    expect(c.kind).toBe("ai-bot");
    expect(c.bot).toMatchObject({ name, category, vendor });
  });

  it.each(["googlebot", "googlebotSmartphone", "bingbot", "applebot", "duckduckbot"] as const)(
    "%s is a search engine",
    (key) => expect(classify(req("/", { "user-agent": UA[key] })).kind).toBe("search-engine"),
  );

  it("Googlebot/Bingbot never become md-request, even with Accept or .md", () => {
    for (const ua of [UA.googlebot, UA.googlebotSmartphone, UA.bingbot]) {
      expect(classify(req("/about.md", { "user-agent": ua })).kind).toBe("search-engine");
      expect(classify(req("/", { "user-agent": ua, accept: "text/markdown" })).kind).toBe("search-engine");
      expect(wantsTwin(classify(req("/x.md", { "user-agent": ua })), parseServeTo(undefined))).toBe(false);
    }
  });

  it("Accept: text/markdown -> md-request (keeps bot identity)", () => {
    const c = classify(req("/pricing", { accept: "text/markdown", "user-agent": UA.claudebot }));
    expect(c.kind).toBe("md-request");
    expect(c.bot?.name).toBe("ClaudeBot");
    expect(c.sourcePath).toBe("/pricing");
  });

  it(".md path -> md-request with stripped source path", () => {
    expect(classify(req("/about.md", { "user-agent": UA.chrome }))).toMatchObject({ kind: "md-request", sourcePath: "/about", mdPath: true });
    expect(classify(req("/index.md")).sourcePath).toBe("/");
    expect(classify(req("/docs/index.md")).sourcePath).toBe("/docs/");
  });

  it("every bot row is unique and matches only itself", () => {
    const names = new Set(AI_BOTS.map((b) => b.name));
    expect(names.size).toBe(AI_BOTS.length);
    for (const b of AI_BOTS) {
      const c = classify(req("/", { "user-agent": `Mozilla/5.0 (compatible; ${b.name}/1.0)` }));
      expect(c.bot?.name, b.name).toBe(b.name);
    }
  });

  it("does not match robots.txt-only tokens as UAs", () => {
    expect(AI_BOTS.some((b) => /extended/i.test(b.pattern))).toBe(false);
  });
});

describe("acceptsMarkdown", () => {
  it.each([
    ["text/markdown", true],
    ["text/markdown, text/html;q=0.9", true],
    ["text/html, text/markdown;q=0.5", false],
    ["text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", false],
    ["*/*", false],
    [null, false],
    ["text/markdown;q=0", false],
  ] as const)("%s -> %s", (h, want) => expect(acceptsMarkdown(h)).toBe(want));
});

describe("paths", () => {
  it("twinPath / stripMd round-trip", () => {
    for (const p of ["/", "/about", "/docs/", "/blog/post-1"]) expect(stripMd(twinPath(p))).toBe(p);
  });
});

describe("SERVE_TO", () => {
  it("defaults to all categories", () => expect([...parseServeTo("")].sort()).toEqual(["on-demand", "search", "training"]));
  it("filters ai-bot by category but always serves md-request", () => {
    const serve = parseServeTo("on-demand,search");
    expect(wantsTwin(classify(req("/", { "user-agent": UA.gptbot })), serve, "crawlers")).toBe(false);
    expect(wantsTwin(classify(req("/", { "user-agent": UA.chatgptUser })), serve, "crawlers")).toBe(true);
    expect(wantsTwin(classify(req("/x.md", { "user-agent": UA.gptbot })), serve, "crawlers")).toBe(true);
    expect(wantsTwin(classify(req("/", { "user-agent": UA.chrome })), serve, "crawlers")).toBe(false);
  });
  it("default mode: the twin only when asked for; AI crawlers may get a rendered page instead", () => {
    const serve = parseServeTo("");
    expect(wantsTwin(classify(req("/", { "user-agent": UA.chatgptUser })), serve)).toBe(false);
    expect(wantsRendered(classify(req("/", { "user-agent": UA.chatgptUser })), serve)).toBe(true);
    expect(wantsTwin(classify(req("/x.md", { "user-agent": UA.gptbot })), serve)).toBe(true);
    expect(wantsTwin(classify(req("/", { "user-agent": UA.chrome, accept: "text/markdown" })), serve)).toBe(true);
    expect(wantsRendered(classify(req("/", { "user-agent": UA.chrome })), serve)).toBe(false);
    // search crawlers: never the twin and never a different rendering
    expect(wantsTwin(classify(req("/x.md", { "user-agent": UA.googlebot, accept: "text/markdown" })), serve)).toBe(false);
    expect(wantsRendered(classify(req("/", { "user-agent": UA.googlebot })), serve)).toBe(false);
  });
});
