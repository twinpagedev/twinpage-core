// SPDX-License-Identifier: MIT
import { NodeHtmlMarkdown } from "node-html-markdown";

const nhm = new NodeHtmlMarkdown({
  bulletMarker: "-",
  codeBlockStyle: "fenced",
  maxConsecutiveNewlines: 2,
  keepDataImages: false,
  useInlineLinks: true,
});

export function tidy(md: string): string {
  return md
    .replace(/ /g, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\[\s*\]\([^)]*\)/g, "") // links with no text
    .replace(/([^\n])\n(!\[)/g, "$1\n\n$2") // images start their own block
    // "\[ Intro \]" -> "[ Intro ]" when it can't form a link (no "(" or "[" right after)
    .replace(/(?<!\\\])\\\[([^\]\n]{0,60}?)\\\](?![(\[:]|\\\[)/g, "[$1]")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * HTML -> markdown. node-html-markdown runs in workerd (Day-1 spike a); the
 * Workers AI toMarkdown binding is the fallback if it ever throws.
 */
export async function toMarkdown(html: string, ai?: Ai): Promise<string> {
  try {
    return tidy(nhm.translate(html));
  } catch (err) {
    if (!ai) throw err;
    const res = (await ai.toMarkdown([{ name: "page.html", blob: new Blob([html], { type: "text/html" }) }])) as unknown as Array<{ format?: string; data?: string; error?: string }>;
    const first = Array.isArray(res) ? res[0] : undefined;
    if (!first || first.format === "error" || typeof first.data !== "string") throw err;
    return tidy(first.data);
  }
}

export const approxTokens = (s: string) => Math.ceil(s.length / 4);
