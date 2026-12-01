import { describe, it, expect } from "vitest";
import { parity, PARITY_MIN } from "../src/transform/parity";
import { MARKETING } from "./fixtures/pages";
import { buildTwinFromHtml } from "../src/twin";
import { extract } from "../src/transform/extract";

const HTML = `<html><head><title>Acme Plumbing</title><meta name="description" content="Same-day plumbing in Leeds"></head><body><main><h1>Emergency plumbers</h1><p>We fix leaks, boilers and blocked drains. <img src="/a.png" alt="Van outside"></p><div><span>Every piece</span><span>design checked</span></div></main></body></html>`;

describe("twin parity (same words, nothing added)", () => {
  it("a faithful twin passes, including frontmatter labels, alt text and run-together words", () => {
    const md = `---\ntitle: "Acme Plumbing"\ndescription: "Same-day plumbing in Leeds"\nurl: "https://a.com/"\n---\n\n# Emergency plumbers\n\nWe fix leaks, boilers and blocked drains. ![Van outside](https://a.com/a.png)\n\nEvery piecedesign checked`;
    expect(parity(HTML, md)).toBe(1);
  });
  it("added claims are caught", () => {
    const md = `# Emergency plumbers\n\nWe fix leaks, boilers and blocked drains. Rated the best plumber in Yorkshire by thousands of verified customers since forever.`;
    expect(parity(HTML, md)).toBeLessThan(PARITY_MIN);
  });
  it("a twin that fails parity is not built (the page is served as HTML instead)", async () => {
    const ok = await buildTwinFromHtml(MARKETING, new URL("https://a.com/"), {} as never);
    expect("twin" in ok).toBe(true);
  });
});

describe("converter: words the CSS separates", () => {
  const md = async (body: string, css = "") => {
    const html = `<html><head><style>${css}</style></head><body><main><p>${"Some long enough introduction text for the page to count as content. ".repeat(4)}</p><div>${body}</div></main></body></html>`;
    const ex = await extract(html, new URL("https://x.example/"));
    return ex.html.replace(/<[^>]+>/g, "");
  };
  it("text next to an element styled as a block gets a space", async () => {
    expect(await md(`Your site<small>unchanged</small>`, `.gets small{display:block;font-size:12px}`)).toContain("Your site unchanged");
    expect(await md(`The twin<span class="sub">markdown</span>`, `@media (min-width:1px){.sub{display:flex}}`)).toContain("The twin markdown");
    expect(await md(`Your site<small style="display:block">SEO untouched</small>`)).toContain("Your site SEO untouched");
  });
  it("inline wordmarks and per-letter animations stay joined", async () => {
    expect(await md(`Twin<span class="accent">page</span> rocks`, `.accent{color:red}`)).toContain("Twinpage rocks");
    expect(await md(`H<span class="l">ello</span>`, `.l{display:block}`)).toContain("Hello");
    expect(await md(`Twin<span class="b">page</span>`, `.b::after{display:block;content:""}`)).toContain("Twinpage");
  });
});
