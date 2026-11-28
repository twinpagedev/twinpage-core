/**
 * Fidelity checker: every text fragment of a twin must already appear on the
 * source page (visible text, image alt text, or the <title>/<meta> values used
 * for frontmatter). Markdown syntax and link targets are ignored.
 */
import { parse } from "node-html-parser";

const norm = (s: string) => s.replace(/ /g, " ").replace(/\s+/g, " ").trim().toLowerCase();

export function sourceCorpus(html: string): string {
  const doc = parse(html, { comment: false });
  doc.querySelectorAll("script, style").forEach((e) => e.remove());
  const parts = [doc.text];
  for (const el of doc.querySelectorAll("[alt], meta[content]")) parts.push(el.getAttribute("alt") ?? el.getAttribute("content") ?? "");
  return norm(parts.join(" \n "));
}

function fragments(markdown: string): string[] {
  const out: string[] = [];
  let body = markdown;
  const fm = markdown.match(/^---\n([\s\S]*?)\n---\n/);
  if (fm) {
    body = markdown.slice(fm[0].length);
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^(\w+): (.*)$/);
      if (!m) continue;
      if (["url", "canonical", "lang", "last_modified"].includes(m[1])) continue;
      out.push(JSON.parse(m[2]));
    }
  }
  for (let line of body.split("\n")) {
    if (/^```/.test(line)) continue;
    if (/^\s*\|?\s*:?-{2,}/.test(line)) continue; // table separator
    line = line
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "\u0000$1\u0000")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "\u0000$1\u0000")
      .replace(/^\s*#{1,6}\s+/, "")
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/, "")
      .replace(/^\s*>\s?/, "")
      .replace(/\*\*|__|~~/g, "")
      .replace(/(^|[^\\])[*_`]/g, "$1")
      .replace(/\\([\\`*_{}\[\]()#+\-.!|>~])/g, "$1");
    for (const piece of line.split(/\||\u0000/)) {
      const t = norm(piece);
      if (t) out.push(t);
    }
  }
  return out;
}

/**
 * Whitespace is ignored in the comparison: the twin may add a space between
 * layout-separated elements, but every non-space character must come from the page.
 */
export function fidelityViolations(markdown: string, sourceHtml: string): string[] {
  const squash = (s: string) => s.replace(/\s+/g, "");
  const corpus = squash(sourceCorpus(sourceHtml));
  return fragments(markdown).map(norm).filter((f) => f && !corpus.includes(squash(f)));
}
