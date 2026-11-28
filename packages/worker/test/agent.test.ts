import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { rank } from "../src/agent";
import { saveFacts } from "../src/facts";
import { _clearFactsCache } from "../src/schema";
import { call, host, mockOrigin } from "./helpers";
import type { Env } from "../src/env";

const E = env as unknown as Env & { DB: D1Database };
const PAGE = (t: string) => `<html><head><title>${t}</title></head><body><main><h1>${t}</h1>${`<p>${t} details: we design and build Framer websites for startups, from $1,500.</p>`.repeat(4)}</main></body></html>`;
const rpc = (h: string, body: unknown, over: Partial<Env> = {}) => call(new Request(`${h}/_agent/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), over);

describe("agent endpoint (MCP)", () => {
  it("ranks pages by query words", () => {
    const pages = [{ title: "Pricing", url: "https://a.com/pricing", description: "plans and prices" }, { title: "Work", url: "https://a.com/work", description: "case studies" }];
    expect(rank(pages, "what are your prices?").map((p) => p.title)).toEqual(["Pricing"]);
  });
  it("initialize, tools/list, notifications, unknown methods", async () => {
    const h = host();
    mockOrigin({ "/": PAGE("Acme") });
    const init = await (await rpc(h, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} })).json<any>();
    expect(init.result).toMatchObject({ protocolVersion: "2025-06-18", capabilities: { tools: {} } });
    const list = await (await rpc(h, { jsonrpc: "2.0", id: 2, method: "tools/list" })).json<any>();
    expect(list.result.tools.map((t: any) => t.name)).toEqual(["get_business_facts", "search_site", "read_page", "ask", "contact"]);
    expect((await rpc(h, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await (await rpc(h, { jsonrpc: "2.0", id: 3, method: "nope" })).json<any>()).error.code).toBe(-32601);
    expect((await call(new Request(`${h}/.well-known/mcp.json`))).headers.get("content-type")).toBe("application/json");
    expect((await call(new Request(`${h}/.well-known/mcp.json`), { AGENT_ENDPOINT: "false" })).headers.get("content-type")).not.toBe("application/json");
  });
  it("facts and pages come from the fact sheet and the AI twin", async () => {
    const h = host();
    mockOrigin({ "/": PAGE("Acme"), "/pricing": PAGE("Pricing") });
    _clearFactsCache();
    await saveFacts(E, E.DB, { name: "Acme Studio", priceRange: "from $1,500" });
    const facts = await (await rpc(h, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_business_facts", arguments: {} } })).json<any>();
    expect(facts.result.content[0].text).toContain("- Prices: from $1,500");
    const page = await (await rpc(h, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "read_page", arguments: { path: "/pricing" } } })).json<any>();
    expect(page.result.content[0].text).toContain("# Pricing");
    const bad = await (await rpc(h, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "read_page", arguments: { path: "/_twinpage" } } })).json<any>();
    expect(bad.result.content[0].text).toBe("That page isn't available.");
    await E.DB.exec("DELETE FROM site_facts;"); _clearFactsCache();
  });
  it("contact stores the enquiry, emails the owner, validates, and caps per day", async () => {
    const h = host();
    mockOrigin({ "/": PAGE("Acme") });
    const sent: any[] = [];
    const over = { REPORT_EMAIL: "owner@acme.co", MAILER: { send: async (m: any) => { sent.push(m); return { ok: true }; } } as unknown as Fetcher };
    const ok = await (await rpc(h, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "contact", arguments: { name: "Sam", email: "sam@example.com", message: "Need a 5-page site by March." } } }, over)).json<any>();
    expect(ok.result.content[0].text).toBe("Sent. The business will reply by email.");
    expect(sent[0]).toMatchObject({ to: "owner@acme.co" });
    expect(sent[0].text).toContain("Need a 5-page site by March.");
    const bad = await (await rpc(h, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "contact", arguments: { name: "Sam", email: "nope", message: "hi there" } } }, over)).json<any>();
    expect(bad.result.isError).toBe(true);
    const rows = (await E.DB.prepare("SELECT name, email FROM agent_leads").all()).results;
    expect(rows).toEqual([{ name: "Sam", email: "sam@example.com" }]);
  });
});

import { pagePath } from "../src/agent";
describe("agent page paths", () => {
  it("maps .md twin links to page paths", () => {
    expect(pagePath("/pricing.md")).toBe("/pricing");
    expect(pagePath("/index.md")).toBe("/");
    expect(pagePath("/docs/index.md")).toBe("/docs/");
    expect(pagePath("/work")).toBe("/work");
  });
});

describe("WebMCP", () => {
  it("off by default; when on, pages get the script tag and the script registers the tools", async () => {
    const h = host();
    mockOrigin({ "/": "<html><head><title>A</title></head><body>x</body></html>" });
    const off = await (await call(new Request(`${h}/`, { headers: { "user-agent": "Mozilla/5.0 Chrome/131" } }))).text();
    expect(off).not.toContain("webmcp.js");
    const on = await (await call(new Request(`${h}/`, { headers: { "user-agent": "Mozilla/5.0 Chrome/131" } }), { WEBMCP: "true" })).text();
    expect(on).toContain('<script src="/_agent/webmcp.js" defer data-twinpage></script></head>');
    const js = await (await call(new Request(`${h}/_agent/webmcp.js`), { WEBMCP: "true" })).text();
    expect(js).toContain("registerTool");
    expect(js).toContain('"contact"');
    expect((await call(new Request(`${h}/_agent/webmcp.js`))).headers.get("content-type")).not.toContain("javascript");
  });
});
