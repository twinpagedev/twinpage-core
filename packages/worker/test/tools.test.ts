import { describe, it, expect } from "vitest";
import { checkBots, generateLlmsTxt, GEN_META_PAGES, ToolError } from "../src/tools";

const html = (t: string, d = "") => new Response(`<html><head><title>${t}</title>${d ? `<meta name="description" content="${d}">` : ""}</head><body><p>${t}</p></body></html>`, { headers: { "content-type": "text/html" } });
const txt = (s: string, type = "text/plain") => new Response(s, { headers: { "content-type": type } });
type Routes = Record<string, () => Response>;
function site(routes: Routes, seen: Array<{ path: string; ua: string }> = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input as RequestInfo, init);
    const u = new URL(req.url);
    seen.push({ path: u.pathname, ua: req.headers.get("user-agent") ?? "" });
    const r = routes[u.host + u.pathname] ?? routes[u.pathname];
    return r ? r() : new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
  }) as typeof fetch;
}

describe("llms.txt generator", () => {
  const sm = `<urlset><url><loc>https://acme.com/</loc></url><url><loc>https://acme.com/pricing</loc></url><url><loc>https://acme.com/blog/one</loc></url><url><loc>https://acme.com/blog/two</loc></url><url><loc>https://other.com/x</loc></url><url><loc>https://acme.com/logo.png</loc></url></urlset>`;
  it("builds a grouped file from the sitemap, linking to normal URLs", async () => {
    const r = await generateLlmsTxt("acme.com", site({
      "/": () => html("Home | Acme", "Coffee roasted weekly."),
      "/sitemap.xml": () => txt(sm, "application/xml"),
      "/pricing": () => html("Pricing", "Plans and prices."),
      "/blog/one": () => html("First post"),
      "/blog/two": () => html("Second post"),
    }));
    expect(r.llmsTxt).toContain("# Acme\n\n> Coffee roasted weekly.");
    expect(r.llmsTxt).toContain("- [Pricing](https://acme.com/pricing): Plans and prices.");
    expect(r.llmsTxt).toContain("## Blog");
    expect(r.llmsTxt).toContain("- [First post](https://acme.com/blog/one)");
    expect(r.llmsTxt).not.toContain(".md");
    expect(r.llmsTxt).not.toContain("other.com");
    expect(r.llmsTxt).not.toContain("logo.png");
    expect(r.sitemap).toMatchObject({ found: true, urls: 4, truncated: false });
    expect(r.existing.found).toBe(false);
  });
  it("follows a sitemap index and robots.txt, reports an existing llms.txt", async () => {
    const r = await generateLlmsTxt("https://acme.com", site({
      "/": () => html("Acme"),
      "/robots.txt": () => txt("User-agent: *\nAllow: /\nSitemap: https://acme.com/sm-index.xml\n"),
      "/sm-index.xml": () => txt(`<sitemapindex><sitemap><loc>https://acme.com/sm-1.xml</loc></sitemap></sitemapindex>`, "application/xml"),
      "/sm-1.xml": () => txt(`<urlset><url><loc>https://acme.com/about</loc></url></urlset>`, "application/xml"),
      "/llms.txt": () => txt("# Acme\n\n> Their own file\n"),
    }));
    expect(r.llmsTxt).toContain("(https://acme.com/about)");
    expect(r.existing).toMatchObject({ found: true });
    expect(r.existing.preview).toContain("Their own file");
  });
  it("without a sitemap it still gives a starter file; reads a bounded number of pages", async () => {
    const r = await generateLlmsTxt("acme.com", site({ "/": () => html("Acme") }));
    expect(r.llmsTxt).toContain("# Acme");
    expect(r.sitemap.found).toBe(false);
    const many = `<urlset>${Array.from({ length: 300 }, (_, i) => `<url><loc>https://acme.com/p${i}</loc></url>`).join("")}</urlset>`;
    const seen: Array<{ path: string; ua: string }> = [];
    const big = await generateLlmsTxt("acme.com", site({ "/": () => html("Acme"), "/sitemap.xml": () => txt(many, "application/xml") }, seen));
    expect(big.sitemap).toMatchObject({ truncated: true, urls: 200 });
    expect(seen.filter((s) => /^\/p\d+$/.test(s.path)).length).toBeLessThanOrEqual(GEN_META_PAGES);
    expect(seen.length).toBeLessThan(40);
  });
  it("refuses private addresses and unreachable sites", async () => {
    await expect(generateLlmsTxt("localhost", site({}))).rejects.toBeInstanceOf(ToolError);
    await expect(generateLlmsTxt("down.com", (async () => { throw new Error("x"); }) as unknown as typeof fetch)).rejects.toBeInstanceOf(ToolError);
  });
});

describe("AI bot checker", () => {
  it("reports blocked AI bots by group, search engines separately, and a firewall difference", async () => {
    const robots = "User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /\n\nContent-Signal: search=yes, ai-train=no\n";
    const r = await checkBots("acme.com", (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input as RequestInfo, init);
      const u = new URL(req.url);
      if (u.pathname === "/robots.txt") return txt(robots);
      if (/GPTBot/.test(req.headers.get("user-agent") ?? "")) return new Response("no", { status: 403, headers: { "content-type": "text/html" } });
      return html("Acme");
    }) as typeof fetch);
    const blocked = r.bots.filter((b) => b.blocked).map((b) => b.name).sort();
    expect(blocked).toEqual(["CCBot", "GPTBot", "PerplexityBot"]);
    expect(r.summary).toMatchObject({ blocked: 3, total: 20, blockedSearch: 1, blockedTraining: 2, blockedOnDemand: 0 });
    expect(r.searchEngines.every((s) => !s.blocked)).toBe(true);
    expect(r.robots.contentSignal).toBe("search=yes, ai-train=no");
    expect(r.live).toEqual({ browser: 200, gptbot: 403, differs: true });
  });
  it("no robots.txt means nothing is blocked by robots.txt", async () => {
    const r = await checkBots("acme.com", site({ "/": () => html("Acme") }));
    expect(r.robots.found).toBe(false);
    expect(r.summary.blocked).toBe(0);
    expect(r.live.differs).toBe(false);
  });
  it("a blanket Disallow blocks every AI bot and search engines too", async () => {
    const r = await checkBots("acme.com", site({ "/": () => html("Acme"), "/robots.txt": () => txt("User-agent: *\nDisallow: /\n") }));
    expect(r.summary.blocked).toBe(20);
    expect(r.searchEngines.every((s) => s.blocked)).toBe(true);
  });
});
