// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Client report as a PDF (agencies hand these to clients). Rendered from HTML
 * with Cloudflare Browser Rendering; without a browser binding, the same HTML
 * is returned so it can be printed to PDF from the browser.
 */
import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "./env";
import { buildWeeklyReport } from "./report";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function reportHtml(env: Env, domain: string, days: number, now = Date.now()): Promise<string> {
  const r = await buildWeeklyReport(env, domain, now, days);
  const white = (env.WHITE_LABEL ?? "").toLowerCase() === "true";
  const to = new Date(now).toISOString().slice(0, 10);
  const from = new Date(now - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return `<!doctype html><html><head><meta charset="utf-8"><title>AI search report · ${esc(domain)}</title>
<style>
  @page{size:A4;margin:18mm 16mm}
  body{font:13px/1.55 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#15171a;margin:0}
  header{border-bottom:2px solid #15171a;padding-bottom:10px;margin-bottom:6px}
  h1{font-size:22px;margin:0}
  .sub{color:#5b6270;font-size:12px;margin-top:4px}
  h3{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#3a3f48;border-top:1px solid #e3e6ea;padding-top:12px}
  ul{padding-left:18px} li{margin:3px 0}
  footer{margin-top:28px;color:#8a919c;font-size:11px}
</style></head><body>
<header><h1>AI search report: ${esc(domain)}</h1><div class="sub">${from} to ${to} · how AI bots read the site, who arrived from AI answers, and how AI assistants describe it</div></header>
${r.body || "<p>No data in this period yet.</p>"}
<footer>${white ? "" : "Prepared with Twinpage · twinpage.dev · "}Generated ${new Date(now).toUTCString()}</footer>
</body></html>`;
}

export async function reportPdf(env: Env, html: string): Promise<Uint8Array | null> {
  if (!env.BROWSER) return null;
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  try {
    browser = await puppeteer.launch(env.BROWSER as any);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    return await page.pdf({ format: "A4", printBackground: true });
  } catch (e) {
    console.error("twinpage: pdf failed", e);
    return null;
  } finally {
    await browser?.close().catch(() => {});
  }
}
