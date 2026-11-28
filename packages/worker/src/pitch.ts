// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Prospect report (for agencies): a one-off AI-search audit of someone else's
 * site. AI readiness + 3 buyer questions (from the prospect's own homepage, or
 * given) asked to up to 2 engines, with who gets named and cited. White-label
 * aware. Capped per site per day (DataForSEO costs ~$0.10 a report).
 */
import type { Env } from "./env";
import { gradeSite, publicUrl } from "./readiness";
import { buildTwinFromHtml } from "./twin";
import { suggestQuestions, withoutBrand } from "./visibility/suggest";
import { analyze, brandTerms } from "./visibility/analyze";
import { enabledEngines } from "./visibility/engines";
import { sourceKind, KIND_LABEL } from "./visibility/sources";

export const PITCH_DAILY_CAP = 10;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function usageTake(env: Env, db: D1Database, kind: string, cap: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const site = env.SITE ?? "";
  const r = await db.prepare(`INSERT INTO usage_daily (site, day, kind, n) VALUES (?1, ?2, ?3, 1)
      ON CONFLICT(site, day, kind) DO UPDATE SET n = n + 1 RETURNING n`).bind(site, day, kind).first<{ n: number }>();
  return (r?.n ?? 1) <= cap;
}

export async function prospectReport(env: Env, input: { url: string; questions?: string[] }, fetcher: typeof fetch = fetch) {
  const u = publicUrl(input.url);
  if (!u) throw new Error("enter the prospect's public website address");
  const domain = u.hostname.replace(/^www\./, "");
  const grade = await gradeSite(u.toString(), fetcher);
  let questions = (input.questions ?? []).map((q) => q.trim()).filter((q) => q.length >= 3).slice(0, 3);
  if (!questions.length) {
    const home = await fetcher(u.toString(), { headers: { "user-agent": "Mozilla/5.0 (compatible; TwinpageGrader/1.0; +https://twinpage.dev)", "x-twinpage-grader": "1" } });
    const built = await buildTwinFromHtml(await home.text(), u, env).catch(() => null);
    if (built && "twin" in built) {
      const s = await suggestQuestions(built.twin.markdown, domain, env, fetcher).catch(() => ({ questions: [] as string[] }));
      questions = withoutBrand(s.questions, brandTerms(domain)).slice(0, 3);
    }
  }
  const all = enabledEngines(env);
  // fast engines only (Google SERP checks can take minutes with retries); everything in parallel
  const engines = [all.find((e) => e.id === "chatgpt"), all.find((e) => e.id === "perplexity"), ...all.filter((e) => e.id !== "google" && e.id !== "ai_mode")].filter((e, i, a) => e && a.indexOf(e) === i).slice(0, 2) as typeof all;
  const results = await Promise.all(questions.map(async (q) => {
    const per = await Promise.all(engines.map(async (e) => {
      try {
        const ans = await e.ask(q, env, fetcher);
        const a = analyze(ans, domain);
        const others = [...new Set(a.sources.map((s) => { try { return new URL(s).hostname.replace(/^www\./, ""); } catch { return ""; } }).filter((h) => h && h !== domain))].slice(0, 5);
        return { engine: e.label, named: a.mentioned, cited: a.cited, sources: others };
      } catch (err) {
        return { engine: e.label, error: err instanceof Error ? err.message : "failed", named: false, cited: false, sources: [] as string[] };
      }
    }));
    return { question: q, answers: per };
  }));
  return { domain, url: u.toString(), grade, questions: results, engines: engines.map((e) => e.label) };
}

export function prospectHtml(r: Awaited<ReturnType<typeof prospectReport>>, whiteLabel: boolean, preparedBy: string): string {
  const fails = r.grade.checks.filter((c) => !c.ok);
  const answered = r.questions.flatMap((q) => q.answers.filter((a) => !("error" in a)));
  const named = answered.filter((a) => a.named).length;
  return `<!doctype html><html><head><meta charset="utf-8"><title>AI search audit · ${esc(r.domain)}</title>
<style>@page{size:A4;margin:18mm 16mm}body{font:13px/1.55 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#15171a;margin:0}
h1{font-size:22px;margin:0}.sub{color:#5b6270;font-size:12px;margin:4px 0 14px}header{border-bottom:2px solid #15171a;padding-bottom:10px}
h3{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#3a3f48;border-top:1px solid #e3e6ea;padding-top:12px;margin-top:20px}
.kpi{display:flex;gap:24px;margin:14px 0}.kpi b{font-size:26px;display:block}.bad{color:#b42318}.ok{color:#067647}
table{border-collapse:collapse;width:100%}td,th{border-top:1px solid #e3e6ea;padding:6px 8px;text-align:left;vertical-align:top;font-size:12px}
footer{margin-top:24px;color:#8a919c;font-size:11px}</style></head><body>
<header><h1>AI search audit: ${esc(r.domain)}</h1><div class="sub">Prepared by ${esc(preparedBy)} · ${new Date().toISOString().slice(0, 10)} · Can AI read this site, and does it recommend it?</div></header>
<div class="kpi"><div><b>${r.grade.score}/100</b>AI readiness (grade ${r.grade.grade})</div><div><b>${named} of ${answered.length}</b>AI answers name ${esc(r.domain)}</div></div>
<h3>What stops AI from reading the site</h3>
${fails.length ? `<ul>${fails.map((c) => `<li><b>${esc(c.label)}</b>: ${esc(c.detail)}. ${esc(c.fix)}</li>`).join("")}</ul>` : "<p>All checks pass.</p>"}
<h3>What AI answers when customers ask</h3>
<table><tr><th>Question</th>${r.engines.map((e) => `<th>${esc(e)}</th>`).join("")}</tr>
${r.questions.map((q) => `<tr><td>${esc(q.question)}</td>${q.answers.map((a) => `<td>${"error" in a ? "–" : a.cited ? '<span class="ok">cited</span>' : a.named ? '<span class="ok">named</span>' : '<span class="bad">not mentioned</span>'}${a.sources.length ? `<br><span style="color:#5b6270">cites: ${a.sources.map((s) => `${esc(s)} (${esc(KIND_LABEL[sourceKind(s)])})`).join(", ")}</span>` : ""}</td>`).join("")}</tr>`).join("")}
</table>
<h3>Next steps</h3><ul><li>Fix the readiness items above so AI can read every page.</li><li>Get listed on the sites AI cites for these questions.</li><li>Track these questions weekly across ChatGPT, Claude, Gemini, Perplexity and Google AI.</li></ul>
<footer>${whiteLabel ? "" : "Made with Twinpage · twinpage.dev · "}AI answers vary by time and location; this is a snapshot.</footer></body></html>`;
}
