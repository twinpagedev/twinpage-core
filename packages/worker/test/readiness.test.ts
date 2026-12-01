import { describe, it, expect } from "vitest";
import { gradeSite, publicUrl, robotsBlocks } from "../src/readiness";

const page = `<html><head><title>Acme Studio</title><meta name="description" content="We build fast Framer websites for startups."><script type="application/ld+json">{"@type":"Organization"}</script></head><body><main><h1>Acme</h1>${"<p>We design and build websites for startups with honest pricing.</p>".repeat(5)}</main></body></html>`;
function site(over: Record<string, Response | (() => Response)> = {}): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input as RequestInfo, init);
    const u = new URL(req.url);
    const tag = req.headers.get("accept") === "text/markdown" ? "#md" : /GPTBot/.test(req.headers.get("user-agent") ?? "") ? "#bot" : "";
    const r = over[u.pathname + tag] ?? over[u.pathname];
    if (r) return typeof r === "function" ? r() : r.clone();
    if (u.pathname === "/") return new Response(page, { headers: { "content-type": "text/html" } });
    return new Response("not found", { status: 404, headers: { "content-type": "text/plain" } });
  }) as typeof fetch;
}

describe("AI-readiness score", () => {
  it("accepts only public sites", () => {
    expect(publicUrl("gwatsin.com")!.toString()).toBe("https://gwatsin.com/");
    expect(publicUrl("http://localhost:8787")).toBeNull();
    expect(publicUrl("https://10.0.0.1/")).toBeNull();
    expect(publicUrl("https://user:pw@a.com/")).toBeNull();
    expect(publicUrl("https://a.com:8443/")).toBeNull();
    expect(publicUrl("ftp://a.com")).toBeNull();
  });
  it("robots.txt: per-bot groups beat *, Allow wins ties, empty Disallow allows", () => {
    const r = "User-agent: *\nDisallow:\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\nAllow: /\n";
    expect(robotsBlocks(r, "GPTBot")).toBe(true);
    expect(robotsBlocks(r, "CCBot")).toBe(true);
    expect(robotsBlocks(r, "ClaudeBot")).toBe(false);
    expect(robotsBlocks(r, "PerplexityBot")).toBe(false);
    expect(robotsBlocks("User-agent: *\nDisallow: /\n", "PerplexityBot")).toBe(true);
  });
  it("a plain site scores low with concrete fixes", async () => {
    const g = await gradeSite("plain-site.com", site());
    const by = Object.fromEntries(g.checks.map((c) => [c.id, c.ok]));
    expect(by).toMatchObject({ reachable: true, "no-js": true, meta: true, schema: true, markdown: false, llms: false, sitemap: false, "content-signals": false });
    expect(g.score).toBeLessThan(75);
  });
  it("a Twinpage site gets markdown, llms.txt, signals; blocked bots and JS shells are caught", async () => {
    const good = await gradeSite("good.com", site({
      "/#md": new Response("# Acme", { headers: { "content-type": "text/markdown" } }),
      "/#bot": new Response("# Acme", { headers: { "content-type": "text/markdown" } }),
      "/llms.txt": new Response("# Acme\n\n- [Home](https://good.com/): the homepage", { headers: { "content-type": "text/plain" } }),
      "/robots.txt": new Response("User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\n", { headers: { "content-type": "text/plain" } }),
      "/sitemap.xml": new Response("<urlset></urlset>", { headers: { "content-type": "application/xml" } }),
    }));
    expect(good.score).toBeGreaterThanOrEqual(90);
    expect(good.grade).toBe("A");
    const bad = await gradeSite("spa.com", site({
      "/": new Response("<html><body><div id=root></div></body></html>", { headers: { "content-type": "text/html" } }),
      "/robots.txt": new Response("User-agent: GPTBot\nDisallow: /\n", { headers: { "content-type": "text/plain" } }),
    }));
    const c = Object.fromEntries(bad.checks.map((x) => [x.id, x]));
    expect(c["no-js"].ok).toBe(false);
    expect(c["ai-bots"].detail).toBe("blocks GPTBot");
  });
  it("unreachable site is an error", async () => {
    await expect(gradeSite("down.com", (async () => { throw new Error("dns"); }) as unknown as typeof fetch)).rejects.toThrow("couldn't reach");
  });
});

import { call, host, mockOrigin } from "./helpers";
import { env as testEnv } from "cloudflare:test";
describe("grader requests are not logged", () => {
  it("a markdown request from the grader leaves no hit row", async () => {
    const h = host();
    mockOrigin({ "/": `<html><body>${"<p>Some text for the twin to keep here.</p>".repeat(10)}</body></html>` });
    await (testEnv as any).DB.exec("DELETE FROM hits;");
    await call(new Request(`${h}/`, { headers: { accept: "text/markdown", "user-agent": "Mozilla/5.0 (compatible; TwinpageGrader/1.0; +https://twinpage.dev)", "x-twinpage-grader": "1" } }));
    expect(((await (testEnv as any).DB.prepare("SELECT COUNT(*) AS n FROM hits").first()) as { n: number }).n).toBe(0);
  });
});

import { gradeProduct, jsonLdObjects } from "../src/readiness";
describe("AI shopping check", () => {
  const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  const body = "<p>A great hand-thrown ceramic mug, 350 ml, dishwasher safe, made in Pune by small-batch potters.</p>".repeat(3);
  const shop = (html: string) => (async () => new Response(html, { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
  it("finds Product in @graph and grades the fields", async () => {
    const full = `<html><head>${ld({ "@context": "https://schema.org", "@graph": [{ "@type": "Organization", name: "Shop" }, { "@type": "Product", name: "Mug", image: "https://shop.com/m.jpg", description: "Mug", brand: { "@type": "Brand", name: "Clay" }, gtin13: "0123456789012", offers: { "@type": "Offer", price: "900", priceCurrency: "INR", availability: "https://schema.org/InStock", hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy" } } }] })}</head><body>${body}</body></html>`;
    expect(jsonLdObjects(full).map((o) => o["@type"])).toContain("Product");
    const g = await gradeProduct("shop.com/mug", shop(full));
    expect(g.score).toBe(100);
    const bare = await gradeProduct("shop.com/mug", shop(`<html><body>${body}</body></html>`));
    expect(bare.checks.filter((c) => !c.ok).map((c) => c.id)).toEqual(["product", "price", "availability", "ids", "brand", "image", "description", "shipping-returns"]);
  });
});
