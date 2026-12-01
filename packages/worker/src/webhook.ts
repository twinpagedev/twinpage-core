// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Alerts to Slack, Microsoft Teams or any webhook (Zapier, Make, n8n).
 * Payload: {text, event, site, data}. Slack and Teams show `text`; automation
 * tools get the structured fields. Only public https URLs are accepted.
 */
import type { Env } from "./env";
import { publicUrl } from "./readiness";

export type HookEvent = "visibility.changed" | "report.weekly" | "lead.received" | "test";

export function validWebhook(u: string): string | null {
  if (!u) return null;
  if (!/^https:\/\//i.test(u.trim())) return null;
  const p = publicUrl(u.trim());
  if (!p) return null;
  const full = new URL(u.trim());
  return `${p.origin}${full.pathname}${full.search}`;
}

export async function sendWebhook(env: Env, event: HookEvent, site: string, text: string, data: unknown = {}, fetcher: typeof fetch = fetch): Promise<boolean> {
  const url = env.ALERT_WEBHOOK ? validWebhook(env.ALERT_WEBHOOK) : null;
  if (!url) return false;
  try {
    const r = await fetcher(url, { method: "POST", headers: { "content-type": "application/json", "user-agent": "Twinpage-Webhook/1.0" }, body: JSON.stringify({ text, event, site, data }), redirect: "manual" });
    return r.ok;
  } catch (e) {
    console.error("twinpage: webhook failed", e);
    return false;
  }
}
