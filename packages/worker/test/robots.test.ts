import { describe, it, expect } from "vitest";
import { augmentRobots, blockedBots } from "../src/robots";
import { call, host, mockOrigin, UA } from "./helpers";
import type { Env } from "../src/env";

describe("robots.txt + AI bot controls", () => {
  it("adds Content-Signal to the * group, Disallow groups for blocked bots, keeps the rest", () => {
    const out = augmentRobots("User-agent: *\nDisallow: /admin\n\nSitemap: https://a.com/sitemap.xml\n", { signal: "search=yes, ai-input=yes, ai-train=no", blocked: ["CCBot"] });
    expect(out).toBe("User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nDisallow: /admin\n\nSitemap: https://a.com/sitemap.xml\n\n# AI crawlers blocked by the site owner (Twinpage)\nUser-agent: CCBot\nDisallow: /\n");
    expect(augmentRobots("User-agent: *\nContent-Signal: ai-train=yes\n", { signal: "x", blocked: [] })).toBe("User-agent: *\nContent-Signal: ai-train=yes\n");
    expect(augmentRobots("", { signal: "search=yes", blocked: [], sitemap: "https://a.com/sitemap.xml" })).toBe("User-agent: *\nContent-Signal: search=yes\nAllow: /\n\nSitemap: https://a.com/sitemap.xml\n");
  });
  it("only known AI bots can be blocked (never search engines)", () => {
    expect(blockedBots({ BLOCK_BOTS: "ccbot, Googlebot, bytespider, nope" } as Env)).toEqual(["CCBot", "Bytespider"]);
  });
  it("serves the augmented robots.txt; blocked bots get 403; Googlebot and humans unaffected", async () => {
    const h = host();
    mockOrigin({ "/robots.txt": new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } }), "/": "<html><body><h1>Hi</h1></body></html>" });
    const r = await call(new Request(`${h}/robots.txt`), { BLOCK_BOTS: "CCBot", CONTENT_SIGNAL_TRAIN: "no", RSL: "false" });
    expect(r.headers.get("x-twinpage")).toBe("robots");
    expect(await r.text()).toBe("User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\n\n# AI crawlers blocked by the site owner (Twinpage)\nUser-agent: CCBot\nDisallow: /\n");
    const ccbot = await call(new Request(`${h}/`, { headers: { "user-agent": "CCBot/2.0 (https://commoncrawl.org/faq/)" } }), { BLOCK_BOTS: "CCBot" });
    expect(ccbot.status).toBe(403);
    expect((await call(new Request(`${h}/`, { headers: { "user-agent": UA.googlebot } }), { BLOCK_BOTS: "CCBot" })).status).toBe(200);
    expect((await call(new Request(`${h}/`, { headers: { "user-agent": UA.chrome } }), { BLOCK_BOTS: "CCBot" })).status).toBe(200);
    expect((await call(new Request(`${h}/`, { headers: { "user-agent": UA.gptbot } }), { BLOCK_BOTS: "CCBot" })).status).toBe(200);
  });
  it("signals off + nothing blocked = robots.txt passes through untouched", async () => {
    const h = host();
    mockOrigin({ "/robots.txt": new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } }) });
    const r = await call(new Request(`${h}/robots.txt`), { ROBOTS_SIGNALS: "false", RSL: "false" });
    expect(r.headers.get("x-twinpage")).not.toBe("robots");
    expect(await r.text()).toBe("User-agent: *\nAllow: /\n");
  });
});

import { rslXml } from "../src/robots";
describe("RSL licensing", () => {
  it("robots.txt points at the RSL file; the file mirrors the training choice", async () => {
    const h = host();
    mockOrigin({ "/robots.txt": new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } }) });
    const robots = await (await call(new Request(`${h}/robots.txt`), { CONTENT_SIGNAL_TRAIN: "no" })).text();
    expect(robots.startsWith(`License: ${h}/.well-known/rsl-license.xml\n`)).toBe(true);
    const x = await call(new Request(`${h}/.well-known/rsl-license.xml`), { CONTENT_SIGNAL_TRAIN: "no" });
    expect(x.headers.get("content-type")).toContain("application/xml");
    const body = await x.text();
    expect(body).toContain('<rsl xmlns="https://rslstandard.org/rsl">');
    expect(body).toContain('<prohibits type="usage">ai-train</prohibits>');
    expect(rslXml("yes")).toContain('<permits type="usage">search ai-index ai-input ai-train</permits>');
    expect(rslXml("yes")).not.toContain("prohibits");
  });
});
