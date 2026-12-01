// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Visibility runner: ask each enabled engine each active question, at most
 * every VIS_INTERVAL_DAYS, within VIS_RUN_BUDGET engine calls per run.
 * `site` is NULL for self-host installs (SQLite `IS` matches NULL).
 */
import type { Env } from "../env";
import { analyze, competitorPresence, hostOf, parseCompetitor, type Competitor } from "./analyze";
import { enabledEngines, NO_AI_OVERVIEW, type Engine, type EngineId } from "./engines";
import { checkAccuracy, rateSentiment, type SentimentMap, type Tone } from "./sentiment";
import { factsText, getFacts } from "../facts";
import { KIND_ACTION, KIND_LABEL, sourceKind, type SourceKind } from "./sources";
import { refreshVolumes } from "./volume";
import { sendAlert } from "../report";

const DAY = 86_400_000;
const int = (v: string | undefined, d: number) => { const n = Number.parseInt(v ?? "", 10); return Number.isFinite(n) && n > 0 ? n : d; };

export interface Prompt { id: number; site: string | null; prompt: string; keyword?: string | null; volume?: number | null; persona?: string | null; city?: string | null }

/** What the engine is actually asked: the question, optionally as a persona and/or from a city. */
export function askedText(p: Pick<Prompt, "prompt" | "persona" | "city">): string {
  let t = p.prompt;
  if (p.city) t = `${t.replace(/[?.!]\s*$/, "")} in ${p.city}?`;
  if (p.persona) t = `I'm ${p.persona}. ${t}`;
  return t;
}
export interface StoredResult {
  prompt_id: number; engine: EngineId; ts: number; mentioned: number | null; cited: number | null;
  position: number | null; excerpt: string | null; sources: string | null; error: string | null; model: string | null;
  answer?: string | null;
  sentiment?: string | null;
  accuracy?: string | null;
}

/** Wrong facts in an answer that names you, checked against your fact sheet. JSON list, or null when there's no sheet / the check failed. */
export async function accuracyFor(env: Env, db: D1Database, domain: string, text: string): Promise<string | null> {
  const facts = await getFacts(env, db).catch(() => null);
  if (!facts || !env.AI) return null;
  try { return JSON.stringify(await checkAccuracy(env, text, facts.name || youName(domain, env.VIS_BRAND), factsText(facts))); } catch (e) {
    console.error("twinpage: accuracy check failed", e);
    return null;
  }
}

/** The name the site goes by in answers: first VIS_BRAND term, else the domain label. */
export function youName(domain: string, configured?: string | null): string {
  const first = (configured ?? "").split(",").map((s) => s.trim()).find(Boolean);
  if (first) return first;
  const label = domain.toLowerCase().replace(/^www\./, "").split(".")[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Rate sentiment for the brands this answer names. Returns the JSON to store ("{}" when none named), or null if rating failed. */
export async function sentimentFor(env: Env, db: D1Database, domain: string, text: string, sources: string[], youNamed: boolean): Promise<string | null> {
  const brands: Record<string, string> = {};
  if (youNamed) brands.You = youName(domain, env.VIS_BRAND);
  for (const c of await listCompetitors(env, db)) if (competitorPresence(text, sources, c).named) brands[c.name] = c.name;
  if (!Object.keys(brands).length) return "{}";
  try { return JSON.stringify(await rateSentiment(env, text, brands)); } catch (e) {
    console.error("twinpage: sentiment failed", e);
    return null;
  }
}

export const siteOf = (env: Env) => env.SITE ?? null;

export async function listPrompts(env: Env, db: D1Database): Promise<Prompt[]> {
  const { results } = await db.prepare("SELECT id, site, prompt, keyword, volume, persona, city FROM vis_prompts WHERE site IS ?1 AND active = 1 ORDER BY id").bind(siteOf(env)).all<Prompt>();
  return results;
}

export async function addPrompt(env: Env, db: D1Database, prompt: string, now = Date.now(), variant: { persona?: string; city?: string } = {}): Promise<Prompt> {
  const p = prompt.replace(/\s+/g, " ").trim();
  const persona = (variant.persona ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  const city = (variant.city ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  if (p.length < 3 || p.length > 300) throw new Error("question must be 3-300 characters");
  const max = int(env.VIS_MAX_PROMPTS, 20);
  const n = (await db.prepare("SELECT COUNT(*) AS n FROM vis_prompts WHERE site IS ?1 AND active = 1").bind(siteOf(env)).first<{ n: number }>())?.n ?? 0;
  if (n >= max) throw new Error(`limit of ${max} questions reached`);
  if (env.VIS_ACCOUNT && env.VIS_ACCOUNT_MAX) {
    const acctMax = int(env.VIS_ACCOUNT_MAX, max);
    const used = (await db.prepare("SELECT COUNT(*) AS n FROM vis_prompts p JOIN tenants t ON t.hostname = p.site WHERE t.owner_email = ?1 AND p.active = 1").bind(env.VIS_ACCOUNT).first<{ n: number }>())?.n ?? 0;
    if (used >= acctMax) throw new Error(`limit of ${acctMax} questions across your sites reached`);
  }
  const dup = await db.prepare("SELECT id FROM vis_prompts WHERE site IS ?1 AND active = 1 AND lower(prompt) = lower(?2) AND persona IS ?3 AND city IS ?4").bind(siteOf(env), p, persona, city).first();
  if (dup) throw new Error("that question is already tracked");
  const r = await db.prepare("INSERT INTO vis_prompts (site, prompt, created_at, persona, city) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id").bind(siteOf(env), p, now, persona, city).first<{ id: number }>();
  return { id: r!.id, site: siteOf(env), prompt: p, persona, city };
}

export async function removePrompt(env: Env, db: D1Database, id: number): Promise<boolean> {
  const r = await db.prepare("UPDATE vis_prompts SET active = 0 WHERE id = ?1 AND site IS ?2").bind(id, siteOf(env)).run();
  return (r.meta.changes ?? 0) > 0;
}

/** Run one engine on one question and store the result (errors are stored too). */
export async function checkOne(env: Env, db: D1Database, domain: string, p: Prompt, engine: Engine, now = Date.now(), fetcher?: typeof fetch) {
  let row: Omit<StoredResult, "prompt_id" | "engine" | "ts">;
  try {
    const answer = await engine.ask(askedText(p), env, fetcher);
    const a = analyze(answer, domain, env.VIS_BRAND);
    const text = answer.text.slice(0, 8000);
    const sentiment = await sentimentFor(env, db, domain, text, a.sources, a.mentioned);
    const accuracy = a.mentioned ? await accuracyFor(env, db, domain, text) : null;
    row = { mentioned: a.mentioned ? 1 : 0, cited: a.cited ? 1 : 0, position: a.position, excerpt: a.excerpt, sources: JSON.stringify(a.sources), error: null, model: answer.model ?? null, answer: text, sentiment, accuracy };
  } catch (err) {
    row = { mentioned: null, cited: null, position: null, excerpt: null, sources: null, error: (err instanceof Error ? err.message : String(err)).slice(0, 200), model: null, answer: null, sentiment: null, accuracy: null };
  }
  await db.prepare(`INSERT INTO vis_results (site, prompt_id, engine, model, ts, mentioned, cited, position, excerpt, sources, error, answer, sentiment, accuracy)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`)
    .bind(p.site, p.id, engine.id, row.model, now, row.mentioned, row.cited, row.position, row.excerpt, row.sources, row.error, row.answer, row.sentiment ?? null, row.accuracy ?? null).run();
  return { prompt_id: p.id, engine: engine.id, ts: now, ...row };
}

/** Engine calls due now (oldest first), capped by the budget. */
export async function dueChecks(env: Env, db: D1Database, now = Date.now()): Promise<Array<{ p: Prompt; engine: Engine }>> {
  const engines = enabledEngines(env);
  if (!engines.length) return [];
  const interval = int(env.VIS_INTERVAL_DAYS, 7) * DAY;
  const prompts = await listPrompts(env, db);
  // a check is due a full interval after its last good answer; a failed attempt is retried after a day
  const { results: last } = await db.prepare(`SELECT prompt_id, engine, MAX(CASE WHEN error IS NULL THEN ts END) AS ok, MAX(ts) AS tried FROM vis_results WHERE site IS ?1 GROUP BY prompt_id, engine`).bind(siteOf(env)).all<{ prompt_id: number; engine: string; ok: number | null; tried: number }>();
  const lastTs = new Map(last.map((r) => [`${r.prompt_id}:${r.engine}`, r]));
  const retry = Math.min(interval, int(env.VIS_RETRY_HOURS, 24) * 3_600_000);
  const due = prompts.flatMap((p) => engines.map((engine) => { const l = lastTs.get(`${p.id}:${engine.id}`); return { p, engine, ts: l?.ok ?? 0, tried: l?.tried ?? 0 }; }))
    .filter((x) => now - x.ts >= interval && now - x.tried >= retry)
    .sort((a, b) => a.ts - b.ts);
  return due.slice(0, int(env.VIS_RUN_BUDGET, 8)).map(({ p, engine }) => ({ p, engine }));
}

/** Scheduled run for one site. Returns how many engine calls were made. */
export interface VisChange { prompt: string; engine: string; what: "now named" | "no longer named" | "now cited" | "no longer cited" }

/** One check with change detection (named/cited gained or lost since the last good answer). */
export async function checkWithChange(env: Env, domain: string, p: Prompt, engine: Engine, now = Date.now(), fetcher?: typeof fetch): Promise<VisChange[]> {
  const db = env.DB!;
  const prev = await db.prepare("SELECT mentioned, cited FROM vis_results WHERE site IS ?1 AND prompt_id = ?2 AND engine = ?3 AND error IS NULL ORDER BY ts DESC LIMIT 1")
    .bind(siteOf(env), p.id, engine.id).first<{ mentioned: number; cited: number }>();
  const cur = await checkOne(env, db, domain, p, engine, now, fetcher);
  const out: VisChange[] = [];
  if (!prev || cur.error !== null) return out;
  if (prev.mentioned !== cur.mentioned) out.push({ prompt: p.prompt, engine: engine.label, what: cur.mentioned ? "now named" : "no longer named" });
  if (prev.cited !== cur.cited) out.push({ prompt: p.prompt, engine: engine.label, what: cur.cited ? "now cited" : "no longer cited" });
  return out;
}

/** After a site's checks: rate sentiment, refresh volumes, alert the owner about changes. */
export async function finishRun(env: Env, domain: string, changes: VisChange[], now = Date.now()): Promise<void> {
  if (!env.DB) return;
  await backfillSentiment(env, env.DB, domain).catch((e) => console.error("twinpage: sentiment backfill failed", e));
  await refreshVolumes(env, env.DB, now).catch((e) => console.error("twinpage: volume refresh failed", e));
  if (changes.length) await sendAlert(env, domain, changes, now).catch((e) => console.error("twinpage: alert failed", e));
}

/** Run jobs `limit` at a time; stop starting new ones after `deadline` (ms epoch). */
export async function pool<T>(jobs: T[], limit: number, run: (j: T) => Promise<void>, deadline = Infinity): Promise<number> {
  const queue = [...jobs];
  let started = 0;
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), queue.length) }, async () => {
    for (let x = queue.shift(); x !== undefined; x = queue.shift()) {
      if (Date.now() > deadline) { queue.length = 0; break; }
      started++;
      await run(x).catch((e) => console.error("twinpage: check failed", e));
    }
  }));
  return started;
}

/** Scheduled run for one site. Returns how many engine calls were made; alerts the owner about gained/lost mentions. */
export async function runDue(env: Env, domain: string, now = Date.now(), fetcher?: typeof fetch): Promise<number> {
  if (!env.DB) return 0;
  const due = await dueChecks(env, env.DB, now);
  const changes: VisChange[] = [];
  // a few at a time: Google AI Overviews can take a couple of minutes, the others seconds
  const n = await pool(due, int(env.VIS_CONCURRENCY, 4), async ({ p, engine }) => { changes.push(...(await checkWithChange(env, domain, p, engine, now, fetcher))); });
  await finishRun(env, domain, changes, now);
  return n;
}

/** Rate stored answers that predate sentiment (or whose rating failed), a few per run. */
export async function backfillSentiment(env: Env, db: D1Database, domain: string, limit = 10): Promise<number> {
  if (!env.AI) return 0;
  const { results } = await db.prepare(`SELECT id, answer, sources, mentioned FROM vis_results
      WHERE site IS ?1 AND error IS NULL AND answer IS NOT NULL AND sentiment IS NULL ORDER BY ts DESC LIMIT ?2`)
    .bind(siteOf(env), limit).all<{ id: number; answer: string; sources: string | null; mentioned: number }>();
  for (const r of results) {
    const s = await sentimentFor(env, db, domain, r.answer, JSON.parse(r.sources ?? "[]"), r.mentioned === 1);
    if (s !== null) await db.prepare("UPDATE vis_results SET sentiment = ?1 WHERE id = ?2").bind(s, r.id).run();
  }
  return results.length;
}

export const MAX_COMPETITORS = 10;

export async function listCompetitors(env: Env, db: D1Database): Promise<Competitor[]> {
  const { results } = await db.prepare("SELECT id, name, domain FROM vis_competitors WHERE site IS ?1 ORDER BY id").bind(siteOf(env)).all<Competitor>();
  return results;
}

export async function addCompetitor(env: Env, db: D1Database, input: string, now = Date.now()): Promise<Competitor> {
  const c = parseCompetitor(input);
  const existing = await listCompetitors(env, db);
  if (existing.length >= MAX_COMPETITORS) throw new Error(`limit of ${MAX_COMPETITORS} competitors reached`);
  if (existing.some((e) => e.name.toLowerCase() === c.name.toLowerCase() || (c.domain && e.domain === c.domain))) throw new Error("that competitor is already tracked");
  const r = await db.prepare("INSERT INTO vis_competitors (site, name, domain, created_at) VALUES (?1, ?2, ?3, ?4) RETURNING id").bind(siteOf(env), c.name, c.domain ?? null, now).first<{ id: number }>();
  return { id: r!.id, ...c };
}

export async function removeCompetitor(env: Env, db: D1Database, id: number): Promise<boolean> {
  const r = await db.prepare("DELETE FROM vis_competitors WHERE id = ?1 AND site IS ?2").bind(id, siteOf(env)).run();
  return (r.meta.changes ?? 0) > 0;
}

/** Dashboard data: latest result per question × engine, plus per-engine rates over the latest results. */
const RANGE_DAYS = 28;
/** 95% Wilson score interval for k successes in n, as whole percents; null when n = 0. */
export function wilson(k: number, n: number): { pct: number; lo: number; hi: number } | null {
  if (!n) return null;
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, m = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { pct: Math.round(p * 100), lo: Math.max(0, Math.round((c - m) * 100)), hi: Math.min(100, Math.round((c + m) * 100)) };
}

export async function visibilityReport(env: Env, db: D1Database, domain = env.SITE || env.VIS_DOMAIN || "") {
  const prompts = await listPrompts(env, db);
  const competitors = await listCompetitors(env, db);
  const engines = enabledEngines(env).map((e) => ({ id: e.id, label: e.label }));
  // latest answer per question × engine, plus the latest error; a newer error doesn't hide an older good answer
  const { results } = await db.prepare(`SELECT r.* FROM vis_results r
      JOIN (SELECT prompt_id, engine, error IS NULL AS ok, MAX(ts) AS ts FROM vis_results WHERE site IS ?1 GROUP BY prompt_id, engine, error IS NULL) l
        ON l.prompt_id = r.prompt_id AND l.engine = r.engine AND l.ts = r.ts
      WHERE r.site IS ?1`).bind(siteOf(env)).all<StoredResult>();
  const active = new Set(prompts.map((p) => p.id));
  const pick = new Map<string, StoredResult>();
  for (const r of results) {
    if (!active.has(r.prompt_id)) continue;
    const k = `${r.prompt_id}:${r.engine}`;
    const cur = pick.get(k);
    if (!cur || (cur.error !== null && r.error === null) || (cur.error === null) === (r.error === null) && r.ts > cur.ts) pick.set(k, r);
  }
  const latest = [...pick.values()];
  // AI answers vary run to run: also count every good answer from the last RANGE_DAYS (several weekly
  // runs per question) and give a 95% range, so one lucky or unlucky answer doesn't read as a trend
  const since = Date.now() - RANGE_DAYS * DAY;
  const { results: windowRows } = await db.prepare(`SELECT prompt_id, engine, mentioned, cited, model FROM vis_results
      WHERE site IS ?1 AND error IS NULL AND ts >= ?2`).bind(siteOf(env), since).all<{ prompt_id: number; engine: string; mentioned: number; cited: number; model: string | null }>();
  const rates = engines.map((e) => {
    const rows = latest.filter((r) => r.engine === e.id && r.error === null);
    const pct = (k: "mentioned" | "cited") => (rows.length ? Math.round((rows.filter((r) => r[k] === 1).length / rows.length) * 100) : null);
    // Google only shows an AI Overview for some queries; count how many had one
    const shown = e.id === "google" ? rows.filter((r) => r.model !== NO_AI_OVERVIEW).length : undefined;
    const win = windowRows.filter((r) => r.engine === e.id && active.has(r.prompt_id) && r.model !== NO_AI_OVERVIEW);
    const named = wilson(win.filter((r) => r.mentioned === 1).length, win.length);
    const cited = wilson(win.filter((r) => r.cited === 1).length, win.length);
    // the model that actually answered most recently (what the API reported)
    const model = rows.map((r) => r.model).find((m) => m && m !== NO_AI_OVERVIEW) ?? null;
    return { ...e, checked: rows.length, mentionRate: pct("mentioned"), citeRate: pct("cited"), ...(shown !== undefined ? { shown } : {}),
      model, range: { answers: win.length, days: RANGE_DAYS, named, cited } };
  });
  const ok = latest.filter((r) => r.error === null);
  const srcOf = (r: StoredResult) => JSON.parse(r.sources ?? "[]") as string[];
  const textOf = (r: StoredResult) => r.answer ?? r.excerpt ?? "";

  // tone: across the latest answers, how often each brand is described positively / neutrally / negatively
  const toneOf = (key: string) => {
    const t: Record<Tone, number> & { examples: Array<{ s: Tone; why: string; engine: string }> } = { positive: 0, neutral: 0, negative: 0, examples: [] };
    for (const r of ok) {
      const m = r.sentiment ? (JSON.parse(r.sentiment) as SentimentMap)[key] : undefined;
      if (!m) continue;
      t[m.s]++;
      if (t.examples.length < 3 && m.why) t.examples.push({ ...m, engine: r.engine });
    }
    return t;
  };

  // share of voice: how often you vs each competitor are named / cited, per engine
  const presence = new Map<StoredResult, Array<{ named: boolean; cited: boolean }>>();
  for (const r of ok) presence.set(r, competitors.map((c) => competitorPresence(textOf(r), srcOf(r), c)));
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
  const shareOfVoice = [
    { name: "You", you: true, ...Object.fromEntries(engines.map((e) => {
      const rows = ok.filter((r) => r.engine === e.id);
      return [e.id, { named: pct(rows.filter((r) => r.mentioned === 1).length, rows.length), cited: pct(rows.filter((r) => r.cited === 1).length, rows.length) }];
    })) },
    ...competitors.map((c, i) => ({ id: c.id, name: c.name, domain: c.domain ?? null, you: false, ...Object.fromEntries(engines.map((e) => {
      const rows = ok.filter((r) => r.engine === e.id);
      return [e.id, { named: pct(rows.filter((r) => presence.get(r)![i].named).length, rows.length), cited: pct(rows.filter((r) => presence.get(r)![i].cited).length, rows.length) }];
    })) })),
  ].map((row) => ({ ...row, tone: toneOf(row.you ? "You" : row.name) }));

  // citation gaps: domains cited for your questions in answers that did NOT cite you
  const site = domain.toLowerCase().replace(/^www\./, "");
  const compDomains = competitors.map((c) => (c.domain ?? "").toLowerCase()).filter(Boolean);
  const gapMap = new Map<string, { domain: string; questions: Set<number>; engines: Set<string>; example: string; competitor: boolean }>();
  for (const r of ok) {
    if (r.cited === 1) continue;
    for (const u of srcOf(r)) {
      const h = hostOf(u);
      if (!h || (site && (h === site || h.endsWith(`.${site}`)))) continue;
      const g = gapMap.get(h) ?? { domain: h, questions: new Set<number>(), engines: new Set<string>(), example: u, competitor: compDomains.some((d) => h === d || h.endsWith(`.${d}`)) };
      g.questions.add(r.prompt_id); g.engines.add(r.engine); gapMap.set(h, g);
    }
  }
  const citationGaps = [...gapMap.values()]
    .sort((a, b) => b.questions.size - a.questions.size || b.engines.size - a.engines.size || a.domain.localeCompare(b.domain))
    .slice(0, 15)
    .map((g) => {
      const kind = sourceKind(g.domain, g.competitor);
      return { domain: g.domain, questions: g.questions.size, engines: [...g.engines], example: g.example, competitor: g.competitor, kind, kindLabel: KIND_LABEL[kind], action: KIND_ACTION[kind] };
    });
  const topSources = citationGaps.slice(0, 8).map((g) => ({ domain: g.domain, n: g.questions }));

  // every domain the AI answers cite (you included), and the mix by source type
  const citeMap = new Map<string, { domain: string; citations: number; questions: Set<number>; engines: Set<string>; you: boolean; competitor: boolean }>();
  for (const r of ok) {
    for (const h of new Set(srcOf(r).map(hostOf).filter((x): x is string => !!x))) {
      const you = !!site && (h === site || h.endsWith(`.${site}`));
      const c = citeMap.get(h) ?? { domain: h, citations: 0, questions: new Set<number>(), engines: new Set<string>(), you, competitor: compDomains.some((d) => h === d || h.endsWith(`.${d}`)) };
      c.citations++; c.questions.add(r.prompt_id); c.engines.add(r.engine); citeMap.set(h, c);
    }
  }
  const citedDomains = [...citeMap.values()]
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain))
    .slice(0, 50)
    .map((c) => {
      const kind = c.you ? "you" : sourceKind(c.domain, c.competitor);
      return { domain: c.domain, citations: c.citations, questions: c.questions.size, engines: [...c.engines], you: c.you, kind, kindLabel: c.you ? "Your site" : KIND_LABEL[kind as SourceKind] };
    });
  const mix = new Map<string, { kind: string; label: string; citations: number }>();
  for (const c of citeMap.values()) {
    const kind = c.you ? "you" : sourceKind(c.domain, c.competitor);
    const m = mix.get(kind) ?? { kind, label: c.you ? "Your site" : KIND_LABEL[kind as SourceKind], citations: 0 };
    m.citations += c.citations; mix.set(kind, m);
  }
  const sourceMix = [...mix.values()].sort((a, b) => b.citations - a.citations);

  return {
    engines,
    rates,
    competitors,
    shareOfVoice,
    citationGaps,
    topSources,
    citedDomains,
    sourceMix,
    prompts: prompts.map((p) => ({
      id: p.id,
      prompt: p.prompt,
      keyword: p.keyword ?? null,
      volume: p.volume ?? null,
      persona: p.persona ?? null,
      city: p.city ?? null,
      results: Object.fromEntries(latest.filter((r) => r.prompt_id === p.id).map((r) => [r.engine, {
        ts: r.ts, mentioned: r.mentioned, cited: r.cited, position: r.position, excerpt: r.excerpt, error: r.error, model: r.model,
        competitorsNamed: r.error === null ? competitors.filter((c) => competitorPresence(textOf(r), srcOf(r), c).named).map((c) => c.name) : [],
        sentiment: r.sentiment ? (JSON.parse(r.sentiment) as SentimentMap) : null,
        wrongFacts: r.accuracy ? (JSON.parse(r.accuracy) as Array<{ claim: string; correct: string }>) : null,
        sources: (JSON.parse(r.sources ?? "[]") as string[]).slice(0, 5),
      }])),
    })),
  };
}


const WEEK = 7 * DAY;
/** Weekly named/cited rates (overall and per engine) over the last `days`, active questions only. */
export async function visibilityTrend(env: Env, db: D1Database, days = 90, now = Date.now()) {
  const since = now - days * DAY;
  const { results } = await db.prepare(`SELECT r.engine, r.ts, r.mentioned, r.cited FROM vis_results r JOIN vis_prompts p ON p.id = r.prompt_id AND p.active = 1
      WHERE r.site IS ?1 AND r.error IS NULL AND r.ts >= ?2 AND (r.model IS NULL OR r.model != 'no-ai-overview')`).bind(siteOf(env), since).all<{ engine: string; ts: number; mentioned: number; cited: number }>();
  const weekOf = (ts: number) => Math.floor((ts - 4 * DAY) / WEEK) * WEEK + 4 * DAY; // weeks start Monday (epoch was a Thursday)
  const buckets = new Map<number, Map<string, { n: number; named: number; cited: number }>>();
  for (const r of results) {
    const w = weekOf(r.ts);
    const m = buckets.get(w) ?? new Map();
    buckets.set(w, m);
    for (const k of [r.engine, "all"]) {
      const b = m.get(k) ?? { n: 0, named: 0, cited: 0 };
      b.n++; b.named += r.mentioned; b.cited += r.cited;
      m.set(k, b);
    }
  }
  const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([w, m]) => ({
    week: new Date(w).toISOString().slice(0, 10),
    ...Object.fromEntries([...m.entries()].map(([k, b]) => [k, { answers: b.n, named: pctOf(b.named, b.n), cited: pctOf(b.cited, b.n) }])),
  }));
}

/** Past answers for one question (newest first). */
export async function answerHistory(env: Env, db: D1Database, promptId: number, limit = 40) {
  const { results } = await db.prepare(`SELECT engine, ts, mentioned, cited, position, excerpt, error, sentiment FROM vis_results
      WHERE site IS ?1 AND prompt_id = ?2 ORDER BY ts DESC LIMIT ?3`).bind(siteOf(env), promptId, limit).all<{ engine: string; ts: number; mentioned: number | null; cited: number | null; position: number | null; excerpt: string | null; error: string | null; sentiment: string | null }>();
  return results.map((r) => ({ ...r, sentiment: r.sentiment ? (JSON.parse(r.sentiment) as SentimentMap).You ?? null : null }));
}
