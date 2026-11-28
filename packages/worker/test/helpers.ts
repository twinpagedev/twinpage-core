import { vi } from "vitest";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import worker from "../src/index";
import type { Env } from "../src/env";

export type Route = (req: Request) => Response | Promise<Response>;

/** Stub outbound fetch with a router keyed by URL (without query). Records every call. */
export function mockOrigin(routes: Record<string, string | Route | Response>) {
  const calls: Request[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input as RequestInfo, init);
    calls.push(req);
    const u = new URL(req.url);
    const r = routes[`${u.origin}${u.pathname}`] ?? routes[u.pathname];
    if (r === undefined) return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
    if (typeof r === "string") return new Response(r, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    if (r instanceof Response) return r.clone();
    return r(req);
  });
  return { calls, spy };
}

export async function call(req: Request, overrides: Partial<Env> = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, { ...(env as unknown as Env), ...overrides }, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

export const UA = {
  chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  bingbot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  gptbot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  chatgptUser: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  claudebot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
};

let n = 0;
/** unique host per test so the shared Cache API never leaks between tests */
export const host = () => `https://site${++n}-${Date.now()}.example`;
