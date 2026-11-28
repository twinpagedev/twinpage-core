// Day-1 spike (a): does node-html-markdown run inside workerd with nodejs_compat?
import { describe, it, expect } from "vitest";
import { NodeHtmlMarkdown } from "node-html-markdown";

describe("spike: node-html-markdown in workerd", () => {
  it("converts html to markdown", () => {
    const md = NodeHtmlMarkdown.translate(
      `<h1>Hello</h1><p>A <a href="https://x.dev/a">link</a> and <strong>bold</strong>.</p>
       <ul><li>one</li><li>two</li></ul>
       <table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>`,
    );
    expect(md).toContain("# Hello");
    expect(md).toContain("[link](https://x.dev/a)");
    expect(md).toContain("**bold**");
    expect(md).toMatch(/\* one|- one/);
    expect(md).toContain("| a | b |");
  });
});
