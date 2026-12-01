// SPDX-License-Identifier: AGPL-3.0-only
/**
 * AI engines asked for visibility checks. Each takes the user's question
 * verbatim (no system prompt, no hint about the site) so the answer is what a
 * normal user would see. An engine is enabled when its own API key is set,
 * or through DataForSEO (one account for ChatGPT, Claude, Gemini, Perplexity)
 * when DATAFORSEO_LOGIN + DATAFORSEO_PASSWORD are set. A direct key wins.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { EngineAnswer } from "./analyze";
import type { Env } from "../env";

export type EngineId = "claude" | "chatgpt" | "perplexity" | "gemini" | "google" | "ai_mode" | "grok" | "deepseek";

export interface Engine {
  id: EngineId;
  label: string;
  ask(prompt: string, env: Env, fetcher?: typeof fetch): Promise<EngineAnswer>;
}

/** Claude with the web search server tool, via the official Anthropic SDK. */
export const claude: Engine = {
  id: "claude",
  label: "Claude",
  async ask(prompt, env, fetcher) {
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(fetcher ? { fetch: fetcher } : {}), maxRetries: 1 });
    const model = env.ANTHROPIC_MODEL || "claude-opus-5-5";
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt }];
    let text = "";
    // URLs cited in the answer rank ahead of URLs the search merely returned
    const cited: string[] = [];
    const searched: string[] = [];
    // a server-tool turn can pause; resume it a few times at most
    for (let turn = 0; turn < 3; turn++) {
      const res = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }],
        messages,
      });
      if (res.stop_reason === "refusal") throw new Error("refusal");
      for (const block of res.content) {
        if (block.type === "text") {
          text += block.text;
          for (const c of block.citations ?? []) if (c.type === "web_search_result_location") cited.push(c.url);
        } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
          for (const r of block.content) if (r.type === "web_search_result") searched.push(r.url);
        }
      }
      if (res.stop_reason !== "pause_turn") return { text, sources: [...cited, ...searched], model: res.model };
      messages.push({ role: "assistant", content: res.content });
    }
    return { text, sources: [...cited, ...searched], model };
  },
};

/** ChatGPT-style answer: OpenAI Responses API with the web search tool. */
export const chatgpt: Engine = {
  id: "chatgpt",
  label: "ChatGPT",
  async ask(prompt, env, fetcher = fetch) {
    const model = env.OPENAI_MODEL || "gpt-5";
    const r = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model, input: prompt, tools: [{ type: "web_search" }] }),
    });
    if (!r.ok) throw await httpError("openai", r);
    const d = (await r.json()) as { model?: string; output?: Array<{ type: string; content?: Array<{ type: string; text?: string; annotations?: Array<{ type: string; url?: string }> }> }> };
    let text = "";
    const sources: string[] = [];
    for (const item of d.output ?? []) {
      if (item.type !== "message") continue;
      for (const c of item.content ?? []) {
        if (c.type !== "output_text") continue;
        text += c.text ?? "";
        for (const a of c.annotations ?? []) if (a.type === "url_citation" && a.url) sources.push(a.url);
      }
    }
    return { text, sources, model: d.model ?? model };
  },
};

/** Perplexity Sonar (search built in). */
export const perplexity: Engine = {
  id: "perplexity",
  label: "Perplexity",
  async ask(prompt, env, fetcher = fetch) {
    const model = env.PERPLEXITY_MODEL || "sonar";
    const r = await fetcher("https://api.perplexity.ai/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.PERPLEXITY_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }),
    });
    if (!r.ok) throw await httpError("perplexity", r);
    const d = (await r.json()) as { model?: string; citations?: string[]; search_results?: Array<{ url?: string }>; choices?: Array<{ message?: { content?: string } }> };
    const sources = [...(d.citations ?? []), ...(d.search_results ?? []).map((s) => s.url ?? "")].filter(Boolean);
    return { text: d.choices?.[0]?.message?.content ?? "", sources, model: d.model ?? model };
  },
};

/** Error with the provider's own message (truncated), never the request or key. */
async function httpError(name: string, r: Response): Promise<Error> {
  const body = (await r.text().catch(() => "")).replace(/\s+/g, " ").trim();
  let msg = body;
  try { const j = JSON.parse(body); msg = j?.error?.message ?? j?.error?.type ?? j?.detail ?? j?.message ?? body; } catch { /* not JSON */ }
  return new Error(`${name} ${r.status}${msg ? `: ${String(typeof msg === "string" ? msg : JSON.stringify(msg)).slice(0, 140)}` : ""}`);
}

// ---- DataForSEO AI Optimization: LLM Responses (live) ----

const DFS_PLATFORM: Record<Exclude<EngineId, "google" | "ai_mode" | "grok" | "deepseek">, string> = { chatgpt: "chat_gpt", claude: "claude", gemini: "gemini", perplexity: "perplexity" };
/** Defaults balance realism and cost (~$0.03-0.05 per check, Nov 2026). Override with DATAFORSEO_MODELS="chatgpt=gpt-5.4,gemini=...". */
export const DFS_DEFAULT_MODELS: Record<Exclude<EngineId, "google" | "ai_mode" | "grok" | "deepseek">, string> = { chatgpt: "gpt-5.4-mini", claude: "claude-sonnet-5-5", gemini: "gemini-3.8-flash", perplexity: "sonar" };
export const LABELS: Record<EngineId, string> = { chatgpt: "ChatGPT", claude: "Claude", gemini: "Gemini", perplexity: "Perplexity", google: "Google AI Overviews", ai_mode: "Google AI Mode", grok: "Grok", deepseek: "DeepSeek" };

const hasDfs = (env: Env) => !!(env.DATAFORSEO_LOGIN && env.DATAFORSEO_PASSWORD);

function dfsModel(env: Env, id: Exclude<EngineId, "google" | "ai_mode" | "grok" | "deepseek">): string {
  for (const pair of (env.DATAFORSEO_MODELS ?? "").split(",")) {
    const [k, v] = pair.split("=").map((x) => x.trim());
    if (k === id && v) return v;
  }
  return DFS_DEFAULT_MODELS[id];
}

/** Drop tracking params the engines add (e.g. ChatGPT's utm_source=openai). */
function cleanUrl(u: string): string {
  try { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (k.startsWith("utm_")) x.searchParams.delete(k); return x.toString(); } catch { return u; }
}

interface DfsAnnotation { url?: string; direct_url?: string }
interface DfsResult {
  model_name?: string;
  items?: Array<{ type: string; sections?: Array<{ type?: string; text?: string; annotations?: DfsAnnotation[] }> }>;
  search_results?: Array<{ url?: string }>;
}

export function dfsEngine(id: Exclude<EngineId, "google" | "ai_mode" | "grok" | "deepseek">): Engine {
  return {
    id,
    label: LABELS[id],
    async ask(prompt, env, fetcher = fetch) {
      const model = dfsModel(env, id);
      const r = await fetcher(`https://api.dataforseo.com/v3/ai_optimization/${DFS_PLATFORM[id]}/llm_responses/live`, {
        method: "POST",
        headers: { authorization: `Basic ${btoa(`${env.DATAFORSEO_LOGIN}:${env.DATAFORSEO_PASSWORD}`)}`, "content-type": "application/json" },
        body: JSON.stringify([{ user_prompt: prompt, model_name: model, web_search: true }]),
      });
      if (!r.ok) throw await httpError(`dataforseo ${id}`, r);
      const d = (await r.json()) as { status_code?: number; status_message?: string; tasks?: Array<{ status_code?: number; status_message?: string; result?: DfsResult[] | null }> };
      const task = d.tasks?.[0];
      if (d.status_code !== 20000 || !task || task.status_code !== 20000) {
        throw new Error(`dataforseo ${id}: ${String(task?.status_message ?? d.status_message ?? "no result").slice(0, 140)}`);
      }
      const res = task.result?.[0];
      let text = "";
      const cited: string[] = [];
      for (const item of res?.items ?? []) {
        if (item.type !== "message") continue;
        for (const sec of item.sections ?? []) {
          text += sec.text ?? "";
          // Gemini annotations point at a Google redirect; direct_url is the real page
          for (const a of sec.annotations ?? []) { const u = a.direct_url || a.url; if (u) cited.push(cleanUrl(u)); }
        }
      }
      const searched = (res?.search_results ?? []).map((s) => (s.url ? cleanUrl(s.url) : "")).filter(Boolean);
      return { text, sources: [...new Set([...cited, ...searched])], model: res?.model_name ?? model };
    },
  };
}

export const gemini = dfsEngine("gemini");

/** Marker stored as the model when Google showed no AI Overview for the query. */
export const NO_AI_OVERVIEW = "no-ai-overview";

interface AioRef { url?: string; domain?: string }
interface SerpItem { type: string; text?: string; markdown?: string; items?: Array<{ text?: string; references?: AioRef[] | null }> | null; references?: AioRef[] | null }

/**
 * Google AI Overviews via the DataForSEO SERP API: the overview that appears at
 * the top of a real Google search for the question (US English by default).
 * resolve_goto_urls turns Google's /goto redirect links into the real pages.
 */
export const google: Engine = {
  id: "google",
  label: LABELS.google,
  async ask(prompt, env, fetcher = fetch) {
    // AI Overviews load asynchronously at Google: DataForSEO's live call often takes
    // 100–120 s, past the ~100 s a Worker subrequest gets through Cloudflare (524s).
    // So: post a task, poll for it with short requests, resubmit on Google-side errors.
    return googleTask(prompt, env, fetcher);
  },
};

export const GOOGLE_ATTEMPTS = 3;
/** Poll timing for Google AI Overviews tasks (tests shorten it). Typical wait: 60–110 s. */
export const googleTiming = { pollMs: 8_000, waitMs: 240_000 };
class RetryableError extends Error {}
const DFS_SERP = "https://api.dataforseo.com/v3/serp/google";
const dfsAuth = (env: Env) => ({ authorization: `Basic ${btoa(`${env.DATAFORSEO_LOGIN}:${env.DATAFORSEO_PASSWORD}`)}`, "content-type": "application/json" });
type SerpTask = { id?: string; status_code?: number; status_message?: string; result?: Array<{ items?: SerpItem[] | null }> | null };

function serpBody(prompt: string, env: Env, kind: "organic" | "ai_mode") {
  return {
    keyword: prompt.slice(0, 700),
    location_code: Number(env.VIS_LOCATION_CODE) || 2840,
    language_code: env.VIS_LANGUAGE || "en",
    ...(kind === "organic" ? { device: "desktop", depth: 10, load_async_ai_overview: true, resolve_goto_urls: true } : {}),
  };
}

function parseSerp(task: SerpTask, kind: "organic" | "ai_mode"): EngineAnswer {
    const aio = (task.result?.[0]?.items ?? []).find((i) => i.type === "ai_overview");
    if (!aio) return { text: "", sources: [], model: NO_AI_OVERVIEW };
    const text = aio.items?.length ? aio.items.map((e) => e.text ?? "").join("\n\n") : (aio.text ?? aio.markdown ?? "");
    const refs = [...(aio.items ?? []).flatMap((e) => e.references ?? []), ...(aio.references ?? [])];
    // unresolved /goto links say nothing about the destination: drop them
    const sources = [...new Set(refs.map((x) => x.url ?? "").filter((u) => u && !/^https?:\/\/(www\.)?google\.com\/goto/.test(u)).map(cleanUrl))];
    return { text, sources, model: kind === "organic" ? "google-ai-overview" : "google-ai-mode" };
}

const retryable = (code: number | undefined) => code === 40101 || (code ?? 0) >= 50000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function googleTask(prompt: string, env: Env, fetcher: typeof fetch): Promise<EngineAnswer> {
  let last: Error | undefined;
  for (let attempt = 0; attempt < GOOGLE_ATTEMPTS; attempt++) {
    const r = await fetcher(`${DFS_SERP}/organic/task_post`, { method: "POST", headers: dfsAuth(env), body: JSON.stringify([{ ...serpBody(prompt, env, "organic"), priority: 2 }]) });
    if (!r.ok) { const e = await httpError("dataforseo google", r); if (r.status >= 500) { last = e; continue; } throw e; }
    const d = (await r.json()) as { status_code?: number; status_message?: string; tasks?: SerpTask[] };
    const t = d.tasks?.[0];
    if (d.status_code !== 20000 || !t?.id || t.status_code !== 20100) {
      const msg = `dataforseo google: ${String(t?.status_message ?? d.status_message ?? "task not created").slice(0, 140)}`;
      if (retryable(t?.status_code)) { last = new RetryableError(msg); continue; }
      throw new Error(msg);
    }
    const deadline = Date.now() + googleTiming.waitMs;
    let resubmit = false;
    while (Date.now() < deadline) {
      await wait(googleTiming.pollMs);
      const g = await fetcher(`${DFS_SERP}/organic/task_get/advanced/${encodeURIComponent(t.id)}`, { headers: dfsAuth(env) });
      if (!g.ok) { if (g.status >= 500) continue; throw await httpError("dataforseo google", g); }
      const gt = ((await g.json()) as { tasks?: SerpTask[] }).tasks?.[0];
      const code = gt?.status_code;
      if (code === 20000 && gt) return parseSerp(gt, "organic");
      if (code === 40601 || code === 40602) continue; // queued / in progress
      const msg = `dataforseo google: ${String(gt?.status_message ?? "no result").slice(0, 140)}`;
      if (retryable(code)) { last = new RetryableError(msg); resubmit = true; break; }
      throw new Error(msg);
    }
    if (!resubmit) throw new Error(`dataforseo google: no answer within ${Math.round(googleTiming.waitMs / 60_000)} minutes`);
  }
  throw last!;
}

async function googleOnce(prompt: string, env: Env, fetcher: typeof fetch, kind: "organic" | "ai_mode") {
    const r = await fetcher(`${DFS_SERP}/${kind}/live/advanced`, { method: "POST", headers: dfsAuth(env), body: JSON.stringify([serpBody(prompt, env, kind)]) });
    const name = kind === "organic" ? "google" : "google ai mode";
    if (!r.ok) {
      const e = await httpError(`dataforseo ${name}`, r);
      throw r.status >= 500 ? new RetryableError(e.message) : e;
    }
    const d = (await r.json()) as { status_code?: number; status_message?: string; tasks?: SerpTask[] };
    const task = d.tasks?.[0];
    if (d.status_code !== 20000 || !task || task.status_code !== 20000) {
      const msg = `dataforseo ${name}: ${String(task?.status_message ?? d.status_message ?? "no result").slice(0, 140)}`;
      throw retryable(task?.status_code) ? new RetryableError(msg) : new Error(msg);
    }
    return parseSerp(task, kind);
}

/** Google AI Mode (the chat-style Google search tab), via the DataForSEO SERP API. */
export const aiMode: Engine = {
  id: "ai_mode",
  label: LABELS.ai_mode,
  async ask(prompt, env, fetcher = fetch) {
    let last: Error | undefined;
    for (let attempt = 0; attempt < GOOGLE_ATTEMPTS; attempt++) {
      try { return await googleOnce(prompt, env, fetcher, "ai_mode"); } catch (e) {
        last = e as Error;
        if (!(e instanceof RetryableError)) throw e;
      }
    }
    throw last!;
  },
};

/** Pull answer text + cited URLs out of an OpenAI-style Responses or Chat Completions payload (xAI, DeepSeek). */
export function parseOpenAIish(d: any): { text: string; sources: string[] } {
  let text = "";
  const sources: string[] = [];
  for (const item of d?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const c of item.content ?? []) {
      if (c?.type !== "output_text") continue;
      text += c.text ?? "";
      for (const a of c.annotations ?? []) if (a?.url) sources.push(a.url);
    }
  }
  const msg = d?.choices?.[0]?.message;
  if (!text && msg) {
    text = typeof msg.content === "string" ? msg.content : "";
    for (const a of msg.annotations ?? []) { const u = a?.url ?? a?.url_citation?.url; if (u) sources.push(u); }
  }
  for (const u of [...(d?.citations ?? []), ...(d?.search_results ?? []).map((s: any) => s?.url)]) if (typeof u === "string") sources.push(u);
  return { text, sources: [...new Set(sources.map(cleanUrl))] };
}

/** Grok (xAI Responses API with the web_search tool). Enabled by XAI_API_KEY. */
export const grok: Engine = {
  id: "grok",
  label: LABELS.grok,
  async ask(prompt, env, fetcher = fetch) {
    const model = env.XAI_MODEL || "grok-4";
    const r = await fetcher("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${env.XAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model, input: prompt, tools: [{ type: "web_search" }] }),
    });
    if (!r.ok) throw await httpError("xai", r);
    const d = await r.json() as any;
    return { ...parseOpenAIish(d), model: d.model ?? model };
  },
};

/** DeepSeek (Chat Completions with its web search tool). Enabled by DEEPSEEK_API_KEY. */
export const deepseek: Engine = {
  id: "deepseek",
  label: LABELS.deepseek,
  async ask(prompt, env, fetcher = fetch) {
    const model = env.DEEPSEEK_MODEL || "deepseek-flash";
    const r = await fetcher("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], tools: [{ type: "deepseek_web_search" }] }),
    });
    if (!r.ok) throw await httpError("deepseek", r);
    const d = await r.json() as any;
    return { ...parseOpenAIish(d), model: d.model ?? model };
  },
};

export const ALL_ENGINES: Engine[] = [chatgpt, claude, gemini, perplexity, google, aiMode, grok, deepseek];

const DIRECT: Partial<Record<EngineId, { engine: Engine; key: (env: Env) => string | undefined }>> = {
  claude: { engine: claude, key: (e) => e.ANTHROPIC_API_KEY },
  chatgpt: { engine: chatgpt, key: (e) => e.OPENAI_API_KEY },
  perplexity: { engine: perplexity, key: (e) => e.PERPLEXITY_API_KEY },
};

export function enabledEngines(env: Env): Engine[] {
  if (env.VIS_OFF_REASON) return [];
  const wanted = (env.VIS_ENGINES ?? "chatgpt,claude,gemini,perplexity,google,ai_mode,grok,deepseek").split(",").map((s) => s.trim()).filter(Boolean);
  const out: Engine[] = [];
  for (const id of ["chatgpt", "claude", "gemini", "perplexity"] as const) {
    if (!wanted.includes(id)) continue;
    const direct = DIRECT[id];
    if (direct?.key(env)) out.push(direct.engine);
    else if (hasDfs(env)) out.push(dfsEngine(id));
  }
  if (wanted.includes("google") && hasDfs(env)) out.push(google);
  if (wanted.includes("ai_mode") && hasDfs(env)) out.push(aiMode);
  if (wanted.includes("grok") && env.XAI_API_KEY) out.push(grok);
  if (wanted.includes("deepseek") && env.DEEPSEEK_API_KEY) out.push(deepseek);
  return out;
}
