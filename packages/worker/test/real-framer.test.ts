// Snapshot of a real Framer site (zegwastudio.com, 2026-11-27) to keep the
// extractor honest on real-world Framer markup.
import { describe, it, expect } from "vitest";
import html from "./fixtures/zegwastudio-home.html?raw";
import { extract } from "../src/transform/extract";
import { toMarkdown } from "../src/transform/markdown";
import { fidelityViolations } from "./fidelity";

describe("real Framer page", async () => {
  const ex = await extract(html, new URL("https://www.zegwastudio.com/"));
  const md = await toMarkdown(ex.html);

  it("uses <main> and produces substantial content", () => {
    expect(ex.region).toBe("main");
    expect(md.length).toBeGreaterThan(3000);
    expect(md).toContain("# The AI‑native tech agency.");
  });

  it("passes the fidelity check", () => expect(fidelityViolations(md, html)).toEqual([]));

  it("layout-separated spans do not run together", () => {
    expect(md).toContain("Design from $1,500");
    expect(md).not.toContain("Designfrom");
  });

  it("links are absolute", () => {
    expect(md).toContain("(https://www.zegwastudio.com/pricing)");
    expect(md).not.toMatch(/\]\(\.\//);
  });
});

describe("real Framer page with split-text headlines (gwatsin.com)", async () => {
  const { default: gw } = await import("./fixtures/gwatsin-home.html?raw");
  const ex = await extract(gw, new URL("https://gwatsin.com/"));
  const md = await toMarkdown(ex.html);

  it("joins one-word blocks into sentences", () => {
    expect(md).toContain("I GOT INTO THIS BECAUSE A GOOD");
    expect(md).not.toMatch(/^GOT$/m);
  });
  it("keeps bracket labels readable without creating links", () => {
    expect(md).toContain("[ Intro ]");
    expect(md).not.toContain("\\[ Intro");
  });
  it("still passes the fidelity check", () => expect(fidelityViolations(md, gw)).toEqual([]));
});
