// SPDX-License-Identifier: MIT
/**
 * JavaScript pre-rendering for AI bots. Some sites ship an empty HTML shell and
 * build the page in the browser; AI crawlers don't run JavaScript, so they see
 * nothing. When a page's HTML has too little text for a twin, we load it in a
 * real browser (Cloudflare Browser Rendering), take the rendered HTML, and
 * build the twin from that. Humans and search engines are never affected:
 * only the twin path calls this, and any failure falls back to the old
 * behaviour (pass the HTML through unchanged).
 */
import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "./env";

/** Marks the render's own requests so the Worker serves them like a human visit and doesn't log them. */
export const RENDER_HEADER = "x-twinpage-render";
const RENDER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Twinpage-Render";
const NAV_TIMEOUT_MS = 15_000;
const SKIP_TYPES = new Set(["image", "media", "font", "stylesheet"]);

export function prerenderEnabled(env: Env): boolean {
  return !!env.BROWSER && (env.PRERENDER ?? "true") !== "false";
}

type Renderer = (env: Env, url: string) => Promise<string | null>;
let override: Renderer | undefined;
/** Tests only: replace the browser with a fake. */
export const _setRenderer = (r?: Renderer) => { override = r; };

/** Load `url` in a headless browser and return the rendered HTML, or null on any failure. */
export async function renderHtml(env: Env, url: string): Promise<string | null> {
  if (override) return override(env, url);
  if (!env.BROWSER) return null;
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  try {
    browser = await puppeteer.launch(env.BROWSER as any);
    const page = await browser.newPage();
    await page.setUserAgent(RENDER_UA);
    await page.setExtraHTTPHeaders({ [RENDER_HEADER]: "1" });
    // text is all we need: skip images, video, fonts and CSS to render faster and cheaper
    await page.setRequestInterception(true);
    page.on("request", (req) => (SKIP_TYPES.has(req.resourceType()) ? req.abort() : req.continue()).catch(() => {}));
    try {
      await page.goto(url, { waitUntil: "networkidle0", timeout: NAV_TIMEOUT_MS });
    } catch {
      // slow pages: take whatever has rendered so far
    }
    return await page.content();
  } catch (err) {
    console.error("twinpage: prerender failed", err);
    return null;
  } finally {
    await browser?.close().catch(() => {});
  }
}
