// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Outgoing email for weekly reports and alerts.
 * - Hosted / our own sites: the MAILER service binding (twinpage-site's private
 *   "Mailer" entrypoint, which holds the Resend key).
 * - Self-host: RESEND_API_KEY + EMAIL_FROM on this Worker.
 */
import type { Env } from "./env";

export interface Email { to: string; subject: string; text: string; html?: string; idempotencyKey?: string }
export interface MailerRpc { send(m: Email): Promise<{ ok: boolean; error?: string }> }

export function emailConfigured(env: Env): boolean {
  return !!env.MAILER || !!(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export async function sendEmail(env: Env, m: Email, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; error?: string }> {
  const out = await send(env, m, fetcher);
  if (!out.ok && env.DB && emailConfigured(env)) {
    // a daily count of failed sends (no address stored), for the status page and alerts
    await env.DB.prepare(`INSERT INTO usage_daily (site, day, kind, n) VALUES ('_ops', ?1, 'email-fail', 1)
        ON CONFLICT(site, day, kind) DO UPDATE SET n = n + 1`).bind(new Date().toISOString().slice(0, 10)).run().catch(() => {});
    console.error("twinpage: email failed", out.error);
  }
  return out;
}

async function send(env: Env, m: Email, fetcher: typeof fetch): Promise<{ ok: boolean; error?: string }> {
  try {
    if (env.MAILER) return await (env.MAILER as unknown as MailerRpc).send(m);
    if (env.RESEND_API_KEY && env.EMAIL_FROM) {
      const res = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json", ...(m.idempotencyKey ? { "idempotency-key": m.idempotencyKey } : {}) },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
      });
      return res.ok ? { ok: true } : { ok: false, error: `resend ${res.status}` };
    }
    return { ok: false, error: "email not configured" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
