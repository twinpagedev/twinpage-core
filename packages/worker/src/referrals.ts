// SPDX-License-Identifier: AGPL-3.0-only
/**
 * AI referrals: a person clicked a link in an AI answer and landed here.
 * Detected from the Referer host, or utm_source (ChatGPT adds
 * utm_source=chatgpt.com to links). Only the source name is kept.
 */
const HOSTS: Array<[RegExp, string]> = [
  [/(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
  [/^gemini\.google\.com$|^bard\.google\.com$/, "Gemini"],
  [/(^|\.)claude\.ai$/, "Claude"],
  [/^copilot\.microsoft\.com$|^copilot\.cloud\.microsoft$/, "Copilot"],
  [/(^|\.)grok\.com$/, "Grok"],
  [/(^|\.)meta\.ai$/, "Meta AI"],
  [/^chat\.deepseek\.com$/, "DeepSeek"],
  [/^chat\.mistral\.ai$/, "Mistral"],
  [/(^|\.)you\.com$/, "You.com"],
  [/(^|\.)phind\.com$/, "Phind"],
];
const UTM: Record<string, string> = {
  "chatgpt.com": "ChatGPT", chatgpt: "ChatGPT", openai: "ChatGPT",
  "perplexity.ai": "Perplexity", perplexity: "Perplexity",
  gemini: "Gemini", "gemini.google.com": "Gemini",
  "claude.ai": "Claude", claude: "Claude",
  copilot: "Copilot", "copilot.microsoft.com": "Copilot",
  grok: "Grok", "grok.com": "Grok", "meta.ai": "Meta AI", deepseek: "DeepSeek",
};

export const AI_SOURCES = [...new Set([...HOSTS.map(([, s]) => s), ...Object.values(UTM)])];

/** Which AI assistant sent this visitor, if any. */
export function aiReferrer(request: Request): string | null {
  const url = new URL(request.url);
  const utm = url.searchParams.get("utm_source")?.toLowerCase().trim();
  if (utm && UTM[utm]) return UTM[utm];
  const ref = request.headers.get("referer");
  if (!ref) return null;
  let host: string;
  try { host = new URL(ref).hostname.toLowerCase(); } catch { return null; }
  if (host === url.hostname.toLowerCase()) return null; // internal navigation
  for (const [re, name] of HOSTS) if (re.test(host)) return name;
  return null;
}
