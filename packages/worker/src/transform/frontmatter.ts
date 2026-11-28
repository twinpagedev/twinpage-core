// SPDX-License-Identifier: MIT
import type { PageMeta } from "./extract";

export interface Frontmatter {
  title?: string;
  description?: string;
  url: string;
  canonical?: string;
  lang?: string;
  last_modified?: string;
}

export function buildFrontmatter(meta: PageMeta, url: string, lastModifiedHeader?: string | null): Frontmatter {
  let last: string | undefined;
  const raw = meta.modified ?? lastModifiedHeader ?? undefined;
  if (raw) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) last = d.toISOString();
  }
  return {
    title: meta.title || meta.ogTitle || undefined,
    description: meta.description || meta.ogDescription || undefined,
    url,
    canonical: meta.canonical,
    lang: meta.lang,
    last_modified: last,
  };
}

/** YAML frontmatter; every value is a JSON string, which is valid YAML. */
export function renderFrontmatter(fm: Frontmatter): string {
  const lines = ["---"];
  for (const [k, v] of Object.entries(fm)) {
    if (v === undefined || v === "") continue;
    lines.push(`${k}: ${JSON.stringify(v)}`);
  }
  lines.push("---");
  return lines.join("\n");
}
