import { describe, it, expect, afterEach } from "vitest";
import { env } from "cloudflare:test";
import { FactsSchema, getFacts, jsonLd, saveFacts } from "../src/facts";
import { _clearFactsCache } from "../src/schema";
import { accuracyFor } from "../src/visibility/run";
import { call, host, mockOrigin, UA } from "./helpers";
import type { Env } from "../src/env";

const E = env as unknown as Env & { DB: D1Database };
const FACTS = { name: "Gwatsin", type: "ProfessionalService", description: "Framer websites for startups.", services: ["Framer design", "Copywriting"], priceRange: "from $1,500", links: ["https://www.linkedin.com/in/x"] };
afterEach(async () => { _clearFactsCache(); await E.DB.exec("DELETE FROM site_facts;"); });

describe("brand fact sheet", () => {
  it("validates and stores facts per site", async () => {
    expect(() => FactsSchema.parse({ name: "" })).toThrow();
    expect(() => FactsSchema.parse({ name: "A", links: ["not a url"] })).toThrow();
    await saveFacts(E, E.DB, FACTS);
    expect(await getFacts(E, E.DB)).toMatchObject({ name: "Gwatsin", services: ["Framer design", "Copywriting"], email: "" });
    expect(await getFacts({ ...E, SITE: "other.com" } as Env, E.DB)).toBeNull();
  });
  it("builds schema.org JSON-LD from facts, or from page meta", () => {
    const ld = jsonLd("https://gwatsin.com", FactsSchema.parse(FACTS)) as any;
    expect(ld["@graph"][0]).toMatchObject({ "@type": "ProfessionalService", name: "Gwatsin", priceRange: "from $1,500", sameAs: ["https://www.linkedin.com/in/x"] });
    expect(ld["@graph"][0].makesOffer).toHaveLength(2);
    const meta = jsonLd("https://a.com", null, { title: "Acme Studio | Home", description: "We build sites." }) as any;
    expect(meta["@graph"][0]).toMatchObject({ "@type": "Organization", name: "Acme Studio", description: "We build sites." });
  });
  it("homepage HTML gets JSON-LD when it has none; other pages, pages with their own JSON-LD, and SCHEMA=false are untouched", async () => {
    const h = host();
    const plain = `<html><head><title>Acme Studio | Home</title><meta name="description" content="We build sites."></head><body><h1>Acme</h1></body></html>`;
    const own = `<html><head><script type="application/ld+json">{"@type":"Thing"}</script></head><body>x</body></html>`;
    mockOrigin({ "/": plain, "/about": plain });
    const on = { SCHEMA: "true" };
    const home = await (await call(new Request(`${h}/`, { headers: { "user-agent": UA.chrome } }), on)).text();
    expect(home).toContain('<script type="application/ld+json" data-twinpage>');
    expect(home).toContain('"name":"Acme Studio"');
    expect(home.indexOf("data-twinpage")).toBeLessThan(home.indexOf("</head>"));
    // Google gets exactly what people get
    expect(await (await call(new Request(`${h}/`, { headers: { "user-agent": UA.googlebot } }), on)).text()).toBe(home);
    // inner pages get WebPage/breadcrumb data instead of the Organization block
    const about = await (await call(new Request(`${h}/about`, { headers: { "user-agent": UA.chrome } }), on)).text();
    expect(about).toContain('"@type":"WebPage"');
    expect(about).not.toContain('"makesOffer"');
    expect(await (await call(new Request(`${h}/`, { headers: { "user-agent": UA.chrome } }), { SCHEMA: "false" })).text()).toBe(plain);
    const h2 = host();
    mockOrigin({ "/": own });
    expect(await (await call(new Request(`${h2}/`, { headers: { "user-agent": UA.chrome } }), on)).text()).toBe(own);
  });
  it("accuracy check runs only with a fact sheet, and stores the wrong facts", async () => {
    const fakeAI = { run: async () => ({ response: { errors: [{ claim: "charges $5,000", correct: "from $1,500" }] } }) } as unknown as Ai;
    expect(await accuracyFor({ ...E, AI: fakeAI } as Env, E.DB, "gwatsin.com", "Gwatsin charges $5,000.")).toBeNull();
    await saveFacts(E, E.DB, FACTS);
    expect(JSON.parse((await accuracyFor({ ...E, AI: fakeAI } as Env, E.DB, "gwatsin.com", "Gwatsin charges $5,000."))!)).toEqual([{ claim: "charges $5,000", correct: "from $1,500" }]);
  });
});

import { checkProfile, hoursText, overlap } from "../src/profile";
describe("Google Business Profile check", () => {
  it("compares the profile with the fact sheet", async () => {
    const f = (async (_i: any, init: any) => {
      expect(JSON.parse(init.body)[0]).toMatchObject({ keyword: "Acme Plumbing Austin", location_code: 2840 });
      return Response.json({ tasks: [{ status_code: 20000, result: [{ items: [{ title: "Acme Plumbing", is_claimed: true, domain: "www.acmeplumbing.com", url: "https://www.acmeplumbing.com/", phone: "+1 512-555-0100", address: "100 Main St, Austin, TX 78701", category: "Plumber", rating: { value: 4.7, votes_count: 88 }, work_time: { work_hours: { timetable: { monday: [{ open: { hour: 8, minute: 0 }, close: { hour: 17, minute: 0 } }] } } } }] }] }] });
    }) as unknown as typeof fetch;
    const facts = FactsSchema.parse({ name: "Acme Plumbing", phone: "(512) 555-0199", address: "100 Main Street, Austin TX 78701" });
    const r = await checkProfile({ DATAFORSEO_LOGIN: "a", DATAFORSEO_PASSWORD: "b" } as Env, "acmeplumbing.com", facts, "Acme Plumbing Austin", f);
    const by = Object.fromEntries(r.checks.map((c) => [c.label, c.ok]));
    expect(by).toMatchObject({ "Profile claimed by the owner": true, "Website link points to your site": true, "Business name": true, Phone: false, Address: true, Rating: true });
    expect(hoursText({ work_hours: { timetable: { monday: [{ open: { hour: 8, minute: 0 }, close: { hour: 17, minute: 30 } }] } } })).toContain("mon 08:00–17:30");
    expect(overlap("Blue Tokai Coffee", "blue tokai coffee roasters")).toBe(1);
  });
});

import { pageJsonLd } from "../src/schema";
describe("structured data on inner pages", () => {
  it("WebPage + breadcrumbs, Article on blog paths, FAQ from visible details/summary", async () => {
    const ld = pageJsonLd(new URL("https://a.com/blog/framer-cost"), { title: "Framer cost | A", description: "d", published: "2026-01-01" }, [{ q: "How much is it?", a: "From $1,500." }, { q: "How long does it take?", a: "Two weeks." }], "Acme") as any;
    const types = ld["@graph"].map((x: any) => x["@type"]);
    expect(types).toEqual(["WebPage", "BreadcrumbList", "Article", "FAQPage"]);
    expect(ld["@graph"][1].itemListElement.map((x: any) => x.name)).toEqual(["Acme", "Blog", "Framer cost"]);
    const h = host();
    const html = `<html><head><title>Pricing | Acme</title></head><body><h1>Pricing</h1><details><summary>Do you offer refunds?</summary><p>Yes, within 14 days of purchase.</p></details><details><summary>Can I pay monthly?</summary><p>Yes, plans are billed monthly.</p></details></body></html>`;
    mockOrigin({ "/pricing": html, "/own": `<html><head><script type="application/ld+json">{}</script></head><body>x</body></html>` });
    const out = await (await call(new Request(`${h}/pricing`, { headers: { "user-agent": UA.chrome } }), { SCHEMA: "true" })).text();
    expect(out).toContain('"@type":"FAQPage"');
    expect(out).toContain('"name":"Do you offer refunds?","acceptedAnswer":{"@type":"Answer","text":"Yes, within 14 days of purchase."}');
    expect(out.indexOf("data-twinpage")).toBeGreaterThan(out.indexOf("<body>"));
    const own = await (await call(new Request(`${h}/own`, { headers: { "user-agent": UA.chrome } }), { SCHEMA: "true" })).text();
    expect(own).not.toContain("data-twinpage");
  });
});
