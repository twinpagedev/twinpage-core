// SPDX-License-Identifier: AGPL-3.0-only
/** Turn one engine answer into the numbers we track. Pure and deterministic. */

export interface EngineAnswer {
  text: string;
  /** source URLs in the order the engine presented them */
  sources: string[];
  model?: string;
}

export interface Analysis {
  mentioned: boolean;
  cited: boolean;
  /** 1-based rank of the site among distinct cited domains, or null */
  position: number | null;
  excerpt: string;
  sources: string[];
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Brand terms for a site: configured names plus the domain and its first label ("gwatsin" from gwatsin.com). */
export function brandTerms(domain: string, configured?: string | null): string[] {
  const d = domain.toLowerCase().replace(/^www\./, "");
  const label = d.split(".")[0];
  const extra = (configured ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return [...new Set([d, ...(label.length >= 4 ? [label] : []), ...extra])];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function mentions(text: string, terms: string[]): boolean {
  const t = text.toLowerCase();
  return terms.some((term) => new RegExp(`(^|[^a-z0-9])${escapeRe(term)}([^a-z0-9]|$)`, "i").test(t));
}

export function analyze(answer: EngineAnswer, domain: string, configuredBrand?: string | null): Analysis {
  const site = domain.toLowerCase().replace(/^www\./, "");
  const isSite = (h: string | null) => !!h && (h === site || h.endsWith(`.${site}`));
  const uniq: string[] = [];
  for (const u of answer.sources) if (u && !uniq.includes(u)) uniq.push(u);
  const sources = uniq.slice(0, 20);
  const domains: string[] = [];
  for (const u of uniq) {
    const h = hostOf(u);
    if (h && !domains.includes(h)) domains.push(h);
  }
  const idx = domains.findIndex((h) => isSite(h));
  return {
    mentioned: mentions(answer.text, brandTerms(site, configuredBrand)),
    cited: idx >= 0,
    position: idx >= 0 ? idx + 1 : null,
    excerpt: answer.text.replace(/\s+/g, " ").trim().slice(0, 600),
    sources,
  };
}

export interface Competitor { id?: number; name: string; domain?: string | null }

/** Is a competitor named in the answer and/or cited among its sources? */
export function competitorPresence(text: string, sources: string[], c: Competitor): { named: boolean; cited: boolean } {
  const terms = [c.name.toLowerCase().trim()].filter((t) => t.length >= 2);
  const dom = (c.domain ?? "").toLowerCase().replace(/^www\./, "");
  if (dom) terms.push(...brandTerms(dom));
  const cited = !!dom && sources.some((u) => { const h = hostOf(u); return !!h && (h === dom || h.endsWith(`.${dom}`)); });
  return { named: mentions(text, [...new Set(terms)]), cited };
}

/** "domain.com", "https://www.domain.com/x" or a plain name -> { name, domain } */
export function parseCompetitor(input: string): Competitor {
  const raw = input.trim().replace(/\s+/g, " ");
  if (!raw || raw.length > 80) throw new Error("competitor must be 1-80 characters");
  const m = raw.match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\/.*)?$/i);
  if (m && !/\s/.test(raw)) {
    const domain = m[1].toLowerCase();
    const label = domain.split(".")[0];
    return { name: label.charAt(0).toUpperCase() + label.slice(1), domain };
  }
  return { name: raw, domain: null };
}
