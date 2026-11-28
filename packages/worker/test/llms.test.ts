import { describe, it, expect, afterEach, vi } from "vitest";
import { call, host, mockOrigin, UA } from "./helpers";
import { parseSitemap, renderLlmsTxt, slugTitle, locToPath, mapLimit, LLMS_FETCH_BUDGET } from "../src/llms";

afterEach(() => vi.restoreAllMocks());

const page = (title: string, desc?: string, body = "x".repeat(300)) =>
  `<html><head><title>${title}</title>${desc ? `<meta name="description" content="${desc}">` : ""}</head><body><main><h1>${title}</h1><p>${body}</p></main></body></html>`;
const xml = (body: string) => new Response(body, { headers: { "content-type": "application/xml" } });
const urlset = (h: string, paths: string[]) =>
  `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>${h}${p}</loc></url>`).join("")}</urlset>`;
const get = (url: string, ua = UA.chrome) => new Request(url, { headers: { "user-agent": ua } });

describe("sitemap parsing", () => {
  it("urlset and index, with entities and CDATA", () => {
    expect(parseSitemap(`<urlset><url><loc>https://a.com/?a=1&amp;b=2</loc></url><url><loc><![CDATA[https://a.com/x]]></loc></url></urlset>`)).toEqual({
      kind: "urlset",
      locs: ["https://a.com/?a=1&b=2", "https://a.com/x"],
    });
    expect(parseSitemap(`<sitemapindex><sitemap><loc>https://a.com/s1.xml</loc></sitemap></sitemapindex>`).kind).toBe("index");
  });

  it("keeps same-site pages only", () => {
    const hosts = new Set(["a.com", "www.a.com"]);
    expect(locToPath("https://www.a.com/blog/x", hosts)).toBe("/blog/x");
    expect(locToPath("https://evil.com/x", hosts)).toBeNull();
    expect(locToPath("https://a.com/brochure.pdf", hosts)).toBeNull();
  });

  it("slug titles", () => {
    expect(slugTitle("/")).toBe("Home");
    expect(slugTitle("/services/lead-generation")).toBe("Lead generation");
    expect(slugTitle("/ai")).toBe("AI");
    expect(slugTitle("/services/it")).toBe("IT");
  });

  it("mapLimit respects the limit and keeps order", async () => {
    let live = 0, peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, async (n) => {
      peak = Math.max(peak, ++live);
      await new Promise((r) => setTimeout(r, 2));
      live--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18]);
    expect(peak).toBe(4);
  });
});

describe("renderLlmsTxt", () => {
  it("groups by first path segment, standalone pages under Pages", () => {
    const txt = renderLlmsTxt("https://a.com", { title: "Acme", description: "We fix things." }, [
      { path: "/", title: "Acme — Home", description: "Home page" },
      { path: "/pricing", title: "Pricing" },
      { path: "/services", title: "Services", description: "All services" },
      { path: "/services/design", title: "Design [new]" },
      { path: "/blog/hello-world" },
    ]);
    expect(txt).toBe(`# Acme

> We fix things.

## Pages

- [Acme — Home](https://a.com/index.md): Home page
- [Pricing](https://a.com/pricing.md)

## Services

- [Services](https://a.com/services.md): All services
- [Design \\[new\\]](https://a.com/services/design.md)

## Blog

- [Hello world](https://a.com/blog/hello-world.md)
`);
  });
});

describe("/llms.txt", () => {
  it("builds from the sitemap with page titles and descriptions", async () => {
    const h = host();
    mockOrigin({
      "/sitemap.xml": xml(urlset(h, ["/", "/pricing", "/services/design", "/services/it"])),
      "/": page("Zegwa Studio", "AI-native agency."),
      "/pricing": page("Pricing", "Every price on one page."),
      "/services/design": page("Design", "Websites and brands."),
      "/services/it": page("IT"),
    });
    const res = await call(get(`${h}/llms.txt`));
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("x-twinpage")).toBe("llms");
    const txt = await res.text();
    expect(txt).toContain("# Zegwa Studio\n\n> AI-native agency.");
    expect(txt).toContain(`- [Pricing](${h}/pricing.md): Every price on one page.`);
    expect(txt).toContain(`## Services\n\n- [Design](${h}/services/design.md): Websites and brands.\n- [IT](${h}/services/it.md)\n`);
  });

  it("follows sitemap indexes and robots.txt Sitemap: lines", async () => {
    const h = host();
    mockOrigin({
      "/robots.txt": new Response(`User-agent: *\nSitemap: ${h}/sitemap_index.xml\n`, { headers: { "content-type": "text/plain" } }),
      "/sitemap_index.xml": xml(`<sitemapindex><sitemap><loc>${h}/pages.xml</loc></sitemap><sitemap><loc>${h}/posts.xml</loc></sitemap></sitemapindex>`),
      "/pages.xml": xml(urlset(h, ["/", "/about"])),
      "/posts.xml": xml(urlset(h, ["/blog/a", "/blog/b"])),
      "/": page("Home"), "/about": page("About us"), "/blog/a": page("Post A"), "/blog/b": page("Post B"),
    });
    const txt = await (await call(get(`${h}/llms.txt`))).text();
    expect(txt).toContain("[About us]");
    expect(txt).toContain("## Blog");
    expect(txt).toContain("[Post B]");
  });

  it("passes through the origin's own llms.txt", async () => {
    const h = host();
    mockOrigin({ "/llms.txt": new Response("# Theirs\n", { headers: { "content-type": "text/plain" } }) });
    const res = await call(get(`${h}/llms.txt`));
    expect(await res.text()).toBe("# Theirs\n");
    expect(res.headers.get("x-twinpage")).toBeNull();
  });

  it("ignores an HTML soft-404 at /llms.txt", async () => {
    const h = host();
    mockOrigin({ "/llms.txt": page("Not found"), "/sitemap.xml": xml(urlset(h, ["/"])), "/": page("Home", "Hi") });
    expect(await (await call(get(`${h}/llms.txt`))).text()).toContain("# Home");
  });

  it("no sitemap: still serves a homepage entry", async () => {
    const h = host();
    mockOrigin({ "/": page("Solo site", "Just one page") });
    const txt = await (await call(get(`${h}/llms.txt`))).text();
    expect(txt).toContain("# Solo site");
    expect(txt).toContain(`- [Solo site](${h}/index.md): Just one page`);
  });

  it("stays within the fetch budget, falls back to slugs, and fills in on the next request", async () => {
    const h = host();
    const paths = ["/", ...Array.from({ length: 60 }, (_, i) => `/p/page-${i}`)];
    const routes: Record<string, string | Response> = { "/sitemap.xml": xml(urlset(h, paths)) };
    for (const p of paths) routes[p] = page(`Title ${p}`);
    const { calls } = mockOrigin(routes);

    const r1 = await call(get(`${h}/llms.txt`));
    const pageFetches1 = calls.filter((c) => new URL(c.url).pathname.startsWith("/p/") || new URL(c.url).pathname === "/").length;
    expect(pageFetches1).toBeLessThanOrEqual(LLMS_FETCH_BUDGET);
    expect(r1.headers.get("x-twinpage-partial")).toBe("1");
    expect(r1.headers.get("cache-control")).toBe("public, max-age=300");
    const t1 = await r1.text();
    expect(t1).toContain("[Page 59]"); // slug fallback
    expect(t1.split("\n").filter((l) => l.startsWith("- ")).length).toBe(61);
  });

  it("caps at 500 URLs", async () => {
    const h = host();
    const paths = Array.from({ length: 700 }, (_, i) => `/x/${i}`);
    mockOrigin({ "/sitemap.xml": xml(urlset(h, paths)) });
    const txt = await (await call(get(`${h}/llms.txt`))).text();
    expect(txt.split("\n").filter((l) => l.startsWith("- ")).length).toBe(500);
  });

  it("served the same to search engines (it is a separate URL, not the twin)", async () => {
    const h = host();
    mockOrigin({ "/": page("Home", "Hi") });
    const res = await call(get(`${h}/llms.txt`, UA.googlebot));
    expect(res.headers.get("x-twinpage")).toBe("llms");
  });

  it("falls back to the origin if generation throws", async () => {
    const h = host();
    mockOrigin({
      "/llms.txt": (req) => {
        if (req.headers.get("user-agent")?.includes("Twinpage")) throw new Error("boom");
        return new Response("origin says 404", { status: 404 });
      },
    });
    const res = await call(get(`${h}/llms.txt`));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("origin says 404");
  });
});

describe("/llms-full.txt", () => {
  it("concatenates twins of the first LLMS_FULL_MAX pages, skipping SPAs and errors", async () => {
    const h = host();
    mockOrigin({
      "/sitemap.xml": xml(urlset(h, ["/", "/a", "/spa", "/gone", "/b", "/c"])),
      "/": page("Home", undefined, "Welcome to the home page. ".repeat(12)),
      "/a": page("Page A", undefined, "Alpha content here. ".repeat(15)),
      "/spa": `<html><body><div id=root></div></body></html>`,
      "/gone": new Response("x", { status: 410 }),
      "/b": page("Page B", undefined, "Bravo content here. ".repeat(15)),
      "/c": page("Page C", undefined, "Charlie. ".repeat(40)),
    });
    const res = await call(get(`${h}/llms-full.txt`), { LLMS_FULL_MAX: "5" });
    const txt = await res.text();
    expect(txt).toContain("# Home");
    expect(txt).toContain("# Page A");
    expect(txt).toContain("# Page B");
    expect(txt).not.toContain("Page C"); // 6th url, beyond LLMS_FULL_MAX
    expect(txt.indexOf("# Page A")).toBeLessThan(txt.indexOf("# Page B"));
    expect(txt.match(/^url: /gm)).toHaveLength(3);
  });

  it("passes through the origin's own llms-full.txt", async () => {
    const h = host();
    mockOrigin({ "/llms-full.txt": new Response("full theirs", { headers: { "content-type": "text/markdown" } }) });
    expect(await (await call(get(`${h}/llms-full.txt`))).text()).toBe("full theirs");
  });
});

describe("partial builds fill in", () => {
  it("llms.txt: a cached partial is served and the rest is fetched in the background", async () => {
    const h = host();
    const paths = ["/", ...Array.from({ length: 60 }, (_, i) => `/p/page-${i}`)];
    const routes: Record<string, string | Response> = { "/sitemap.xml": xml(urlset(h, paths)) };
    for (const p of paths) routes[p] = page(`Title ${p}`);
    mockOrigin(routes);
    const r1 = await call(get(`${h}/llms.txt`));
    expect(r1.headers.get("x-twinpage-partial")).toBe("1");
    await r1.text();
    const r2 = await call(get(`${h}/llms.txt`)); // serves partial, refills in waitUntil
    expect(r2.headers.get("x-twinpage-partial")).toBe("1");
    await r2.text();
    const r3 = await call(get(`${h}/llms.txt`));
    expect(r3.headers.get("x-twinpage-partial")).toBeNull();
    const t3 = await r3.text();
    expect(t3).toContain("[Title /p/page-59]");
    expect(t3).not.toContain("[Page 59]");
  });

  it("llms-full.txt completes too", async () => {
    const h = host();
    const paths = Array.from({ length: 45 }, (_, i) => `/p/${i}`);
    const routes: Record<string, string | Response> = { "/sitemap.xml": xml(urlset(h, paths)) };
    for (const p of paths) routes[p] = page(`T${p}`);
    const { calls } = mockOrigin(routes);
    await (await call(get(`${h}/llms-full.txt`))).text();
    await (await call(get(`${h}/llms-full.txt`))).text();
    const r3 = await call(get(`${h}/llms-full.txt`));
    expect(r3.headers.get("x-twinpage-partial")).toBeNull();
    expect((await r3.text()).match(/^url: /gm)).toHaveLength(45);
    void calls;
  });
});

describe("subrequest budget (Workers Free plan: 50 per invocation)", () => {
  it.each(["/llms.txt", "/llms-full.txt"])("%s never exceeds SUBREQUEST_BUDGET fetch + cache calls per request, on a 120-page site", async (path) => {
    const { SUBREQUEST_BUDGET } = await import("../src/llms");
    const h = host();
    const paths = ["/", ...Array.from({ length: 119 }, (_, i) => `/p/page-${i}`)];
    const routes: Record<string, string | Response> = { "/sitemap.xml": xml(urlset(h, paths)) };
    for (const p of paths) routes[p] = page(`Title ${p}`, undefined, "Content here. ".repeat(30));
    const { calls } = mockOrigin(routes);
    const cache = (globalThis as unknown as { caches: { default: Cache } }).caches.default;
    const match = vi.spyOn(cache, "match");
    const put = vi.spyOn(cache, "put");
    let last = "";
    for (let i = 0; i < 6; i++) {
      calls.length = 0; match.mockClear(); put.mockClear();
      const res = await call(get(`${h}${path}`));
      last = await res.text();
      const used = calls.length + match.mock.calls.length + put.mock.calls.length;
      expect(used, `request ${i + 1}`).toBeLessThanOrEqual(SUBREQUEST_BUDGET);
      if (!res.headers.get("x-twinpage-partial") && i > 0) break;
    }
    if (path === "/llms.txt") {
      expect(last).toContain("[Title /p/page-118]");
      expect(last).not.toContain("[Page 118]");
    }
  });
});
