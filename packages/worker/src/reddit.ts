// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reddit threads AI may cite: Google results for site:reddit.com on your brand
 * and your tracked topics (DataForSEO SERP, ~$0.01 a query). Threads that
 * mention you or a competitor are flagged; the rest are chances to answer.
 */
import type { Env } from "./env";
import { brandTerms, mentions } from "./visibility/analyze";
import { listCompetitors, listPrompts } from "./visibility/run";
import { keywordOf } from "./visibility/volume";
import { marketOf } from "./profile";

export interface Thread { title: string; url: string; snippet: string; query: string; you: boolean; competitors: string[] }

async function serp(env: Env, keyword: string, fetcher: typeof fetch) {
  const m = marketOf(env);
  const r = await fetcher("https://api.dataforseo.com/v3/serp/google/organic/live/regular", {
    method: "POST",
    headers: { authorization: `Basic ${btoa(`${env.DATAFORSEO_LOGIN}:${env.DATAFORSEO_PASSWORD}`)}`, "content-type": "application/json" },
    body: JSON.stringify([{ keyword, location_code: m.code, language_code: m.language, depth: 10 }]),
  });
  if (!r.ok) return [];
  const d = (await r.json()) as any;
  const t = d.tasks?.[0];
  if (t?.status_code !== 20000) return [];
  return ((t.result?.[0]?.items ?? []) as any[]).filter((i) => i.type === "organic").map((i) => ({ title: String(i.title ?? ""), url: String(i.url ?? ""), snippet: String(i.description ?? "") }));
}

export async function redditThreads(env: Env, db: D1Database, domain: string, fetcher: typeof fetch = fetch): Promise<Thread[]> {
  if (!env.DATAFORSEO_LOGIN || !env.DATAFORSEO_PASSWORD) throw new Error("needs DataForSEO (DATAFORSEO_LOGIN + DATAFORSEO_PASSWORD)");
  const terms = brandTerms(domain, env.VIS_BRAND);
  const brand = env.VIS_BRAND?.split(",")[0]?.trim() || domain.replace(/^www\./, "").split(".")[0];
  const prompts = await listPrompts(env, db);
  const topics = [...new Set(prompts.map((p) => p.keyword || keywordOf(p.prompt)).filter(Boolean))].slice(0, 3);
  const queries = [`site:reddit.com "${brand}"`, ...topics.map((t) => `site:reddit.com ${t}`)];
  const competitors = await listCompetitors(env, db);
  const seen = new Set<string>();
  const out: Thread[] = [];
  const results = await Promise.all(queries.map((q) => serp(env, q, fetcher).then((items) => ({ q, items }))));
  for (const { q, items } of results) {
    for (const it of items) {
      const key = it.title.toLowerCase();
      if (!it.title || seen.has(key)) continue;
      seen.add(key);
      const text = `${it.title} ${it.snippet}`;
      out.push({ ...it, query: q.replace(/^site:reddit\.com\s*/, ""), you: mentions(text, terms), competitors: competitors.filter((c) => mentions(text, [c.name.toLowerCase(), ...(c.domain ? [c.domain.split(".")[0]] : [])])).map((c) => c.name) });
    }
  }
  return out.sort((a, b) => Number(b.you) - Number(a.you) || b.competitors.length - a.competitors.length).slice(0, 30);
}
