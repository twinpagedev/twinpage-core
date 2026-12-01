// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Weekly email report and change alerts. Plain text first (it's what people
 * read on phones), with a light HTML version. Never includes the dashboard token.
 */
import type { Env } from "./env";
import { emailConfigured, sendEmail } from "./email";
import { sendWebhook } from "./webhook";
import { aiVisits, bots as botsReport, summary } from "./dashboard/api";
import { visibilityReport, type VisChange } from "./visibility/run";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pct = (x: number | null | undefined) => (x == null ? "–" : `${x}%`);
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** ISO week id like 2026-W48, for idempotency keys. */
export function isoWeek(ts: number): string {
  const d = new Date(ts);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const footer = (domain: string) =>
  `Dashboard: https://${domain}/_twinpage\n\nYou get this because Twinpage runs on ${domain}. To stop these emails, reply "stop".`;

export async function buildWeeklyReport(env: Env, domain: string, now = Date.now(), days = 7): Promise<{ subject: string; text: string; html: string; body: string }> {
  const db = env.DB!;
  const [s, b, av, vis] = await Promise.all([
    summary(env, days, now),
    botsReport(env, days, now),
    aiVisits(env, days, now).catch(() => ({ total: 0, bySource: [] as Array<{ source: string; visits: number }> })),
    visibilityReport(env, db, domain).catch(() => null),
  ]);
  const lines: string[] = [];
  const html: string[] = [];
  const section = (title: string, rows: string[]) => {
    if (!rows.length) return;
    lines.push(title.toUpperCase(), ...rows.map((r) => `• ${r}`), "");
    html.push(`<h3 style="margin:20px 0 6px;font:600 14px system-ui">${esc(title)}</h3><ul style="margin:0;padding-left:18px">${rows.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`);
  };

  const change = s.previous ? ` (${signed(s.visits - s.previous)} vs the ${days} days before)` : "";
  section("AI bots reading your site", [
    `${s.visits} visits from ${s.bots} AI bots${change}`,
    ...(s.twins ? [`${s.twins} AI-ready pages served`] : []),
    ...b.slice(0, 3).map((x) => `${x.bot} (${x.vendor}): ${x.visits}`),
  ]);
  section("People who came from AI answers", av.total ? [`${av.total} visit${av.total === 1 ? "" : "s"}`, ...av.bySource.slice(0, 4).map((x) => `${x.source}: ${x.visits}`)] : ["None in this period yet"]);

  let named = 0, checked = 0;
  if (vis && vis.prompts.length) {
    for (const r of vis.rates) { checked += r.checked; named += Math.round(((r.mentionRate ?? 0) * r.checked) / 100); }
    section("AI visibility (API answers with web search; they can differ from the app, and vary run to run)", vis.rates.filter((r) => r.checked).map((r) =>
      `${r.label}: named in ${pct(r.mentionRate)}, cited in ${pct(r.citeRate)} of ${r.checked} answers` +
      (r.range?.named ? ` · range ${r.range.named.lo}–${r.range.named.hi}% over ${r.range.answers} answers in ${r.range.days} days` : "") +
      (r.model ? ` · ${r.model}` : "")));
    const comps = vis.shareOfVoice.filter((x: any) => !x.you).map((x: any) => {
      const vals = vis.engines.map((e) => x[e.id]?.named ?? 0);
      return { name: x.name, avg: vals.length ? Math.round(vals.reduce((a: number, v: number) => a + v, 0) / vals.length) : 0 };
    }).filter((x) => x.avg > 0).sort((a, b) => b.avg - a.avg).slice(0, 3);
    section("Competitors AI names most", comps.map((c) => `${c.name}: named in ${c.avg}% of answers`));
    section("Where AI looks instead of you", vis.citationGaps.slice(0, 3).map((g) => `${g.domain} (cited for ${g.questions} question${g.questions === 1 ? "" : "s"})`));
  }

  const subject = `Twinpage weekly · ${domain}: ${s.visits} AI bot visits${checked ? `, named in ${named} of ${checked} AI answers` : ""}`;
  const text = [`Your week in AI search for ${domain}`, "", ...lines, footer(domain)].join("\n");
  const htmlBody = `<div style="font:15px/1.55 system-ui,sans-serif;color:#111;max-width:560px"><p>Your week in AI search for <b>${esc(domain)}</b></p>${html.join("")}<p style="margin-top:22px"><a href="https://${esc(domain)}/_twinpage">Open your dashboard</a></p><p style="color:#777;font-size:12px">You get this because Twinpage runs on ${esc(domain)}. To stop these emails, reply "stop".</p></div>`;
  return { subject, text, html: htmlBody, body: html.join("") };
}

/** Monday digest. Idempotent per site and ISO week. */
export async function sendWeeklyReport(env: Env, domain: string, now = Date.now()): Promise<boolean> {
  if (!env.DB) return false;
  const hook = !!env.ALERT_WEBHOOK;
  if (!hook && (!env.REPORT_EMAIL || !emailConfigured(env))) return false;
  const r = await buildWeeklyReport(env, domain, now);
  if (hook) await sendWebhook(env, "report.weekly", domain, `*${r.subject}*\n${r.text.split("\n").slice(2, 30).join("\n")}`);
  if (!env.REPORT_EMAIL || !emailConfigured(env)) return hook;
  const out = await sendEmail(env, { to: env.REPORT_EMAIL, ...r, idempotencyKey: `weekly-${domain}-${isoWeek(now)}` });
  if (!out.ok) console.error("twinpage: weekly report failed", out.error);
  return out.ok;
}

/** One email per scheduled run listing mentions/citations gained or lost. */
export async function sendAlert(env: Env, domain: string, changes: VisChange[], now = Date.now()): Promise<boolean> {
  if (!changes.length) return false;
  if (env.ALERT_WEBHOOK) {
    const lines = changes.map((c) => `${c.what.startsWith("now") ? "🟢" : "🔴"} ${c.engine} ${c.what} for “${c.prompt}”`);
    await sendWebhook(env, "visibility.changed", domain, `AI answers changed for ${domain}:\n${lines.join("\n")}`, { changes });
  }
  if (!env.REPORT_EMAIL || !emailConfigured(env)) return !!env.ALERT_WEBHOOK;
  const gained = changes.filter((c) => c.what.startsWith("now"));
  const lost = changes.filter((c) => !c.what.startsWith("now"));
  const fmt = (c: VisChange) => `${c.engine} ${c.what} for “${c.prompt}”`;
  const subject = `Twinpage alert · ${domain}: ${gained.length ? `${gained.length} gained` : ""}${gained.length && lost.length ? ", " : ""}${lost.length ? `${lost.length} lost` : ""} in AI answers`;
  const text = [
    `AI answers changed for ${domain}:`, "",
    ...(gained.length ? ["GAINED", ...gained.map((c) => `• ${fmt(c)}`), ""] : []),
    ...(lost.length ? ["LOST", ...lost.map((c) => `• ${fmt(c)}`), ""] : []),
    footer(domain),
  ].join("\n");
  const out = await sendEmail(env, { to: env.REPORT_EMAIL, subject, text, idempotencyKey: `alert-${domain}-${now}` });
  return out.ok;
}
