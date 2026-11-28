// SPDX-License-Identifier: MIT
/**
 * The single source of truth for crawler user agents.
 *
 * Contributors: add a bot by appending one row. Match is a case-insensitive
 * substring of the User-Agent header, so pick the vendor's documented token
 * (e.g. "GPTBot"), not the full UA string. Put more specific tokens before
 * less specific ones if one contains the other.
 *
 * Do NOT add robots.txt-only tokens such as Google-Extended or
 * Applebot-Extended: they never appear in a User-Agent header.
 */

export type BotCategory = "on-demand" | "search" | "training";

export interface BotInfo {
  name: string;
  vendor: string;
  category: BotCategory;
  /** case-insensitive substring of the User-Agent */
  pattern: string;
}

export const AI_BOTS: readonly BotInfo[] = [
  // on-demand: a person asked an assistant to read this page right now
  { name: "ChatGPT-User", vendor: "OpenAI", category: "on-demand", pattern: "chatgpt-user" },
  { name: "Claude-User", vendor: "Anthropic", category: "on-demand", pattern: "claude-user" },
  { name: "Perplexity-User", vendor: "Perplexity", category: "on-demand", pattern: "perplexity-user" },
  { name: "MistralAI-User", vendor: "Mistral", category: "on-demand", pattern: "mistralai-user" },
  { name: "DuckAssistBot", vendor: "DuckDuckGo", category: "on-demand", pattern: "duckassistbot" },
  { name: "Meta-ExternalFetcher", vendor: "Meta", category: "on-demand", pattern: "meta-externalfetcher" },

  // search / answer index
  { name: "OAI-SearchBot", vendor: "OpenAI", category: "search", pattern: "oai-searchbot" },
  { name: "Claude-SearchBot", vendor: "Anthropic", category: "search", pattern: "claude-searchbot" },
  { name: "PerplexityBot", vendor: "Perplexity", category: "search", pattern: "perplexitybot" },
  { name: "YouBot", vendor: "You.com", category: "search", pattern: "youbot" },

  // training
  { name: "GPTBot", vendor: "OpenAI", category: "training", pattern: "gptbot" },
  { name: "ClaudeBot", vendor: "Anthropic", category: "training", pattern: "claudebot" },
  { name: "anthropic-ai", vendor: "Anthropic", category: "training", pattern: "anthropic-ai" },
  { name: "CCBot", vendor: "Common Crawl", category: "training", pattern: "ccbot" },
  { name: "Bytespider", vendor: "ByteDance", category: "training", pattern: "bytespider" },
  { name: "Amazonbot", vendor: "Amazon", category: "training", pattern: "amazonbot" },
  { name: "Meta-ExternalAgent", vendor: "Meta", category: "training", pattern: "meta-externalagent" },
  { name: "cohere-ai", vendor: "Cohere", category: "training", pattern: "cohere-ai" },
  { name: "Diffbot", vendor: "Diffbot", category: "training", pattern: "diffbot" },
  { name: "Timpibot", vendor: "Timpi", category: "training", pattern: "timpibot" },
];

export interface SearchCrawler {
  name: string;
  vendor: string;
  pattern: string;
}

/**
 * Classic search crawlers. These ALWAYS get the unchanged human site, never the
 * twin, whatever they ask for. Over-matching here is safe (it only means
 * passthrough), so the Google/Bing families are listed broadly.
 */
export const SEARCH_CRAWLERS: readonly SearchCrawler[] = [
  { name: "Googlebot", vendor: "Google", pattern: "googlebot" },
  { name: "Google-InspectionTool", vendor: "Google", pattern: "google-inspectiontool" },
  { name: "GoogleOther", vendor: "Google", pattern: "googleother" },
  { name: "AdsBot-Google", vendor: "Google", pattern: "adsbot-google" },
  { name: "Mediapartners-Google", vendor: "Google", pattern: "mediapartners-google" },
  { name: "Storebot-Google", vendor: "Google", pattern: "storebot-google" },
  { name: "Bingbot", vendor: "Microsoft", pattern: "bingbot" },
  { name: "BingPreview", vendor: "Microsoft", pattern: "bingpreview" },
  { name: "adidxbot", vendor: "Microsoft", pattern: "adidxbot" },
  { name: "DuckDuckBot", vendor: "DuckDuckGo", pattern: "duckduckbot" },
  { name: "Applebot", vendor: "Apple", pattern: "applebot" },
  { name: "YandexBot", vendor: "Yandex", pattern: "yandexbot" },
  { name: "Baiduspider", vendor: "Baidu", pattern: "baiduspider" },
];
