// SPDX-License-Identifier: MIT
/**
 * "Same words, nothing added": the share of the twin's words that also appear in the
 * source page (visible text, alt/title/aria-label text and meta tags, which the frontmatter
 * and image descriptions come from). Markdown syntax and URLs are ignored.
 */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', mdash: "-", ndash: "-", hellip: "..." };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : " "; }
  return ENTITIES[e.toLowerCase()] ?? " ";
});
const words = (s: string) => decode(s).toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{3,}/gu) ?? [];

export function pageWords(html: string): Set<string> {
  const attrs = [...html.matchAll(/\s(?:alt|title|aria-label|content|placeholder|value)\s*=\s*("([^"]*)"|'([^']*)')/gi)].map((m) => m[2] ?? m[3] ?? "").join(" ");
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, " ").replace(/<[^>]+>/g, " ");
  return new Set([...words(text), ...words(attrs)]);
}

/** 0..1: how much of the twin is made of words from the page. */
export function parity(html: string, markdown: string): number {
  const src = pageWords(html);
  const md = markdown
    .replace(/\]\([^)]*\)/g, "]")           // link and image targets
    .replace(/https?:\/\/\S+/g, " ")        // bare URLs (frontmatter source)
    .replace(/^(?:url|canonical|source|lang|last_modified|date|published|image):.*$/gim, " ") // frontmatter lines that are data, not words
    .replace(/^[a-z_]+:/gim, " ");          // other frontmatter keys (title:, description:) are labels, not added words
  const tw = words(md).filter((w) => !/^\d+$/.test(w));
  if (!tw.length) return 1;
  // two page words that ended up side by side without a space ("piece"+"design") aren't added words
  const glued = (w: string) => { for (let i = 1; i < w.length; i++) { const a = w.slice(0, i), b = w.slice(i); if ((src.has(a) || /^\d+$/.test(a) || a.length < 3) && (src.has(b) || /^\d+$/.test(b) || b.length < 3) && (src.has(a) || src.has(b))) return true; } return false; };
  return tw.filter((w) => src.has(w) || glued(w)).length / tw.length;
}

export const PARITY_MIN = 0.97;
