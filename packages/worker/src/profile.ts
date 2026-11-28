// SPDX-License-Identifier: MIT
/**
 * Google Business Profile vs the brand fact sheet (and the site itself).
 * AI answers for local searches lean on the Business Profile (Google AI Mode,
 * Maps) and review sites, so mismatched phone, address, hours or website
 * confuse them. DataForSEO business_data/google/my_business_info (~$0.005).
 */
import type { Env } from "./env";
import type { Facts } from "./facts";

export const MARKETS: Array<{ code: number; country: string; language: string }> = [
  { code: 2840, country: "United States", language: "en" }, { code: 2826, country: "United Kingdom", language: "en" },
  { code: 2124, country: "Canada", language: "en" }, { code: 2036, country: "Australia", language: "en" },
  { code: 2356, country: "India", language: "en" }, { code: 2554, country: "New Zealand", language: "en" },
  { code: 2372, country: "Ireland", language: "en" }, { code: 2702, country: "Singapore", language: "en" },
  { code: 2710, country: "South Africa", language: "en" }, { code: 2276, country: "Germany", language: "de" },
  { code: 2250, country: "France", language: "fr" }, { code: 2724, country: "Spain", language: "es" },
  { code: 2380, country: "Italy", language: "it" }, { code: 2528, country: "Netherlands", language: "nl" },
  { code: 2076, country: "Brazil", language: "pt" }, { code: 2484, country: "Mexico", language: "es" },
  { code: 2784, country: "United Arab Emirates", language: "en" },
];

export const marketOf = (env: Env) => {
  const code = Number(env.VIS_LOCATION_CODE) || 2840;
  return { code, language: env.VIS_LANGUAGE || MARKETS.find((m) => m.code === code)?.language || "en", country: MARKETS.find((m) => m.code === code)?.country ?? `location ${code}` };
};

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
const digits = (s: string) => s.replace(/\D+/g, "").slice(-10);
const tokens = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 1));
export function overlap(a: string, b: string): number {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const hhmm = (t?: { hour: number; minute: number }) => (t ? `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}` : "");
export function hoursText(work: any): string {
  const tt = work?.work_hours?.timetable;
  if (!tt) return "";
  return DAYS.map((d) => `${d.slice(0, 3)} ${(tt[d] ?? []).map((s: any) => `${hhmm(s.open)}–${hhmm(s.close)}`).join(", ") || "closed"}`).join(" · ");
}

export interface ProfileCheck { label: string; ok: boolean | null; profile: string; yours: string }

export async function checkProfile(env: Env, siteDomain: string, facts: Facts | null, query: string, fetcher: typeof fetch = fetch) {
  if (!env.DATAFORSEO_LOGIN || !env.DATAFORSEO_PASSWORD) throw new Error("needs DataForSEO (DATAFORSEO_LOGIN + DATAFORSEO_PASSWORD)");
  const m = marketOf(env);
  const r = await fetcher("https://api.dataforseo.com/v3/business_data/google/my_business_info/live", {
    method: "POST",
    headers: { authorization: `Basic ${btoa(`${env.DATAFORSEO_LOGIN}:${env.DATAFORSEO_PASSWORD}`)}`, "content-type": "application/json" },
    body: JSON.stringify([{ keyword: query.slice(0, 200), location_code: m.code, language_code: m.language }]),
  });
  if (!r.ok) throw new Error(`dataforseo ${r.status}`);
  const d = (await r.json()) as any;
  const t = d.tasks?.[0];
  // 40102 = "No Search Results": no profile for that query
  if (t?.status_code === 40102) return { found: false, query, market: m.country, checks: [] as ProfileCheck[] };
  if (t?.status_code !== 20000) throw new Error(`dataforseo: ${t?.status_message ?? "no result"}`);
  const it = t.result?.[0]?.items?.[0];
  if (!it) return { found: false, query, market: m.country, checks: [] as ProfileCheck[] };
  const site = siteDomain.toLowerCase().replace(/^www\./, "");
  const profDomain = String(it.domain ?? "").toLowerCase().replace(/^www\./, "");
  const checks: ProfileCheck[] = [
    { label: "Profile claimed by the owner", ok: !!it.is_claimed, profile: it.is_claimed ? "claimed" : "not claimed", yours: "" },
    { label: "Website link points to your site", ok: !!profDomain && (profDomain === site || profDomain.endsWith(`.${site}`)), profile: it.url ?? "none", yours: `https://${site}/` },
    { label: "Business name", ok: facts?.name ? overlap(it.title ?? "", facts.name) >= 0.6 : null, profile: it.title ?? "", yours: facts?.name ?? "(add it to your fact sheet)" },
    { label: "Phone", ok: facts?.phone ? digits(it.phone ?? "") === digits(facts.phone) : null, profile: it.phone ?? "none", yours: facts?.phone || "(add it to your fact sheet)" },
    { label: "Address", ok: facts?.address ? overlap(it.address ?? "", facts.address) >= 0.6 : null, profile: it.address ?? "none", yours: facts?.address || "(add it to your fact sheet)" },
    { label: "Hours", ok: null, profile: hoursText(it.work_time) || "not listed", yours: facts?.hours || "(add it to your fact sheet)" },
    { label: "Category", ok: null, profile: it.category ?? "", yours: facts?.type ?? "" },
    { label: "Rating", ok: it.rating?.value ? it.rating.value >= 4 : null, profile: it.rating?.value ? `${it.rating.value} ★ from ${it.rating.votes_count} reviews` : "no reviews", yours: "" },
  ];
  return { found: true, query, market: m.country, title: it.title, checks };
}
