# Twinpage core

**Your site, as AI sees it.** Open-source core of [Twinpage](https://twinpage.dev).

A Cloudflare Worker that sits in front of your website and gives AI bots (GPTBot, ClaudeBot, PerplexityBot…) a clean markdown copy of every page, serves `llms.txt`, logs which AI bots read what (no IPs), and tracks whether ChatGPT, Perplexity and Google's AI answers mention you. People and search engines get your site unchanged.

- **Self-host it:** see [packages/worker/README.md](packages/worker/README.md). You need a Cloudflare account (Workers Paid, $5/mo, for the full feature set) and, for AI answer tracking, your own API keys.
- **Or let us run it:** [twinpage.dev](https://twinpage.dev) does the setup, the AI checks and the weekly emails for you: paste your URL, add one DNS record.

## Licensing

Edge engine: MIT. Dashboard and AI visibility: AGPL-3.0. See [LICENSING.md](LICENSING.md). The Twinpage name and logo: [TRADEMARK.md](TRADEMARK.md).

Contributions: [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).
