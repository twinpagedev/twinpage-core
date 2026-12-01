import { describe, it, expect } from "vitest";
import { inCidr, prefixesOf, verifyBot, clientIp, _clearRanges } from "../src/verify";

describe("bot IP verification", () => {
  it("CIDR matching for IPv4 and IPv6", () => {
    expect(inCidr("20.171.206.5", "20.171.206.0/24")).toBe(true);
    expect(inCidr("20.171.207.5", "20.171.206.0/24")).toBe(false);
    expect(inCidr("2001:4860:4801:10::1", "2001:4860:4801:10::/64")).toBe(true);
    expect(inCidr("2001:4860:4801:11::1", "2001:4860:4801:10::/64")).toBe(false);
    expect(inCidr("1.2.3.4", "2001:db8::/32")).toBe(false);
  });
  it("reads CIDRs from any list format", () => {
    expect(prefixesOf({ prefixes: [{ ipv4Prefix: "1.2.3.0/24" }, { ipv6Prefix: "2001:db8::/32" }] })).toEqual(["1.2.3.0/24", "2001:db8::/32"]);
    expect(prefixesOf({ bots: { ClaudeBot: ["160.79.104.0/23", "not an ip"] } })).toEqual(["160.79.104.0/23"]);
  });
  it("verified / not on the list / no list", async () => {
    _clearRanges();
    const f = (async (u: string) => (String(u).includes("gptbot.json") ? Response.json({ prefixes: [{ ipv4Prefix: "20.171.206.0/24" }] }) : new Response("no", { status: 404 }))) as unknown as typeof fetch;
    expect(await verifyBot("GPTBot", "20.171.206.9", f)).toBe(1);
    expect(await verifyBot("GPTBot", "8.8.8.8", f)).toBe(0);
    expect(await verifyBot("Bytespider", "8.8.8.8", f)).toBeNull(); // publishes no list
    expect(await verifyBot("GPTBot", null, f)).toBeNull();
  });
  it("forwarded sites take the visitor IP from the connector header, others from Cloudflare", () => {
    const r = new Request("https://a.com/", { headers: { "cf-connecting-ip": "9.9.9.9", "x-twinpage-client-ip": "20.171.206.9" } });
    expect(clientIp(r, {} as never)).toBe("9.9.9.9");
    expect(clientIp(r, { ORIGIN_MARK: "1" } as never)).toBe("20.171.206.9");
  });
});
