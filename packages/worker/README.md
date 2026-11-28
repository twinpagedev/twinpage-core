# Twinpage Worker

**Your site, as AI sees it.** A Cloudflare Worker that sits in front of your website and:

- gives AI bots (GPTBot, ClaudeBot, ChatGPT-User, PerplexityBot…) a clean **markdown twin** of every page,
- serves **`/llms.txt`** and **`/llms-full.txt`**, built from your sitemap,
- logs **which AI bots read which pages** (no IPs), and
- shows it all in a private **dashboard** at `/_twinpage`, including **View as AI** for any path.

People and search engines (Googlebot, Bingbot…) get your site **unchanged**.

Open source (MIT engine, AGPL-3.0 dashboard, see [LICENSING.md](../../LICENSING.md)). Runs on your own Cloudflare account: Workers + D1 + Cache API.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/twinpagedev/twinpage-core/tree/main/packages/worker)

The button forks this folder into your GitHub, creates the Worker and its D1 database, runs the migration and asks for a `DASHBOARD_TOKEN`. Then add your route or custom domain and the `ORIGIN_*` settings from [step 2](#2-pick-a-mode) in the Cloudflare dashboard (Worker → Settings), or follow the manual setup below.

---

## 5-minute setup

You need a Cloudflare account, your domain on Cloudflare DNS, and Node 20+.

### 1. Get the code

```bash
git clone https://github.com/twinpagedev/twinpage-core.git
```

```bash
cd twinpage-core && pnpm install && cd packages/worker
```

(npm works too: `npm install` inside `packages/worker`.)

### 2. Pick a mode

| Your site is hosted… | Mode | Why |
|---|---|---|
| anywhere, with the DNS record **proxied** (orange cloud) on Cloudflare | **route** | The Worker runs on a route in front of your existing origin. |
| on **Framer**, **Webflow** or another builder that wants a DNS-only record | **proxy** | The Worker *is* your domain and fetches pages from the builder's address. |
| on **Cloudflare Workers / Pages** | **proxy** + service binding | See [Origin is a Worker](#origin-is-a-worker). |

#### Route mode

In `wrangler.toml`:

```toml
routes = [{ pattern = "example.com/*", zone_name = "example.com" }]

[vars]
ORIGIN_MODE = "route"
```

#### Proxy mode (Framer, Webflow)

In `wrangler.toml`:

```toml
routes = [{ pattern = "example.com", custom_domain = true }]

[vars]
ORIGIN_MODE = "proxy"
ORIGIN_URL = "https://yoursite.framer.website"   # or https://yoursite.webflow.io
```

Before you deploy, check these four things. Proxy mode changes who answers your domain:

1. **The builder address must answer directly.** `curl -sI https://yoursite.framer.website` should return `200`, not a redirect to `example.com`. If it redirects, disconnect the custom domain in the builder (keep the site published on its builder address). Otherwise requests loop.
2. **Canonical tags.** With the custom domain disconnected, some builders point `<link rel="canonical">` and the sitemap at their own address. Check `curl -s https://yoursite.framer.website | grep -i canonical`. If it doesn't say `https://example.com/…`, set the canonical/site URL in the builder's SEO settings before you switch, or your search ranking may move to the builder address.
3. **DNS.** Cloudflare custom domains need the hostname free: delete the existing `A`/`CNAME` record for `example.com` that points at the builder. The deploy below creates the new one.
4. **www.** Add a second custom domain for `www.example.com` if you use it, or keep your existing www redirect.

### 3. Deploy

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

The first deploy also **creates the D1 database** automatically. Then create its table and set your dashboard password:

```bash
npx wrangler d1 migrations apply DB --remote
```

```bash
TOKEN=$(openssl rand -hex 32); echo "Dashboard token: $TOKEN"; printf %s "$TOKEN" | npx wrangler secret put DASHBOARD_TOKEN
```

Save the printed token in your password manager; it's the dashboard login.

### 4. Check it

```bash
curl -s -A "GPTBot/1.2" https://example.com/ | head -20
```

You should see markdown with a `---` frontmatter block and the response header `x-twinpage: twin`. In a browser your site looks exactly as before. Then open:

```
https://example.com/_twinpage?token=YOUR_DASHBOARD_TOKEN
```

The token is swapped for a 30-day HttpOnly cookie, and the token is removed from the URL. The **Setup check** panel confirms the origin, sitemap, llms.txt, database and the last bot seen.

> Your own test requests with a bot user agent are logged like real bot visits. To keep your numbers clean, delete them:
> `npx wrangler d1 execute DB --remote --command "DELETE FROM hits"`

### JavaScript-only sites (pre-rendering)

If a page's HTML has under 200 characters of text (a React/Vue/SPA shell), Twinpage loads it in **Cloudflare Browser Rendering**, waits for the network to go quiet (15 s cap), and builds the twin from the rendered page. Images, video, fonts and CSS are skipped to keep renders fast. Rendered twins are cached for `PRERENDER_TTL` seconds (default 21600 = 6 h) and marked `x-twinpage-rendered: js`.

- Needs the `[browser] binding = "BROWSER"` block in `wrangler.toml` (included). Workers Paid includes 10 browser-hours a month; Workers Free allows 10 minutes a day.
- Only AI bots that get the twin trigger a render. Humans, Googlebot and Bingbot never do.
- If rendering fails or the page is still empty, the HTML is passed through unchanged with `x-twinpage: spa-skip`.
- Turn it off with `PRERENDER = "false"`.

**Cost:** Workers, D1 and the Cache API all have free tiers. Building a twin of a large page can take more than the Workers Free plan's 10 ms CPU per request; twins are cached for an hour, but for busy or heavy sites use **Workers Paid ($5/month)**.

---

## What each visitor gets

| Request | Response |
|---|---|
| A person (any browser) | Your page, byte for byte, plus `Link: <…/page.md>; rel="alternate"; type="text/markdown"` |
| Search crawlers: Googlebot, Bingbot, DuckDuckBot, Applebot, YandexBot, Baiduspider (+ Google/Bing variants) | Your page, untouched. **Never** the twin, even if they ask for `.md` or `Accept: text/markdown`. |
| Known AI bot in `SERVE_TO` | The markdown twin |
| Anyone asking `/page.md` or sending `Accept: text/markdown` | The markdown twin |
| `/llms.txt`, `/llms-full.txt` | Generated from your sitemap, unless your origin already serves its own (then yours is passed through). |

**The twin** is the page's main content (`<main>`, then `<article>`, then `[role=main]`, then `<body>`) with nav, header, footer, asides, scripts, styles, forms, cookie banners and hidden elements removed. It keeps headings, lists, tables, links (made absolute) and images that have alt text. Frontmatter carries `title`, `description`, `url`, `canonical`, `lang` and `last_modified`.

**Fidelity rule:** a twin only ever contains text that is on the human page. Nothing is added or reworded. The test suite checks this on every build, including against a real Framer page.

Twin response headers:

```
content-type: text/markdown; charset=utf-8
vary: accept, user-agent
x-markdown-tokens: <≈ characters / 4>
content-signal: ai-train=<CONTENT_SIGNAL_TRAIN>, search=yes, ai-input=yes
cache-control: public, max-age=3600
x-twinpage: twin
```

**Passthrough, always.** Non-`GET` requests, non-200 or non-HTML responses, JavaScript-only pages that can't be rendered (see below) and *any* error inside Twinpage all fall back to your origin. Twinpage is built so it can't take your site down.

## Configuration

All set in `[vars]` in `wrangler.toml`:

| Variable | Default | |
|---|---|---|
| `ORIGIN_MODE` | `route` | `route` or `proxy` |
| `ORIGIN_URL` | | Required in proxy mode, e.g. `https://yoursite.framer.website` |
| `SERVE_TO` | `on-demand,search,training` | Which AI bot groups get the twin. Others get your normal page. |
| `CONTENT_SIGNAL_TRAIN` | `no` | `yes` allows AI training in the `content-signal` header |
| `LOG_HUMANS` | `false` | `true` keeps one *daily total* of human visits (never per-visit rows) |
| `LLMS_FULL_MAX` | `50` | Pages included in `/llms-full.txt` |
| `CACHE_TTL` | `3600` | Seconds a twin stays cached |
| `PUBLIC_STATS` | `false` | `true` exposes 30-day totals at `/_twinpage/api/public` (no paths) |
| `DASHBOARD_TOKEN` | | **Secret** (`wrangler secret put`). No token = dashboard disabled. |
| `VIS_DOMAIN` | | Your domain, for AI visibility tracking and weekly checks |
| `VIS_BRAND` | | Other names you go by, comma-separated (the domain name is used anyway) |
| `VIS_ENGINES` | all 6 | Subset of `chatgpt,claude,gemini,perplexity,google,ai_mode` |
| `VIS_LOCATION_CODE` / `VIS_LANGUAGE` | `2840` / `en` | Market for Google AI Overviews, AI Mode, search volume and the Business Profile check (DataForSEO location codes) |
| `VIS_MAX_PROMPTS` | `20` | Questions you can track |
| `REPORT_EMAIL` | | Where the Monday report, alerts and agent enquiries go |
| `BLOCK_BOTS` | | AI bots to block, e.g. `CCBot,Bytespider` (403 + robots.txt). Search engines can't be blocked. |
| `ROBOTS_SIGNALS` | `true` | Add a `Content-Signal` line to robots.txt |
| `RSL` | `true` | Serve an RSL license file and a `License:` line in robots.txt |
| `SCHEMA` | `true` | Add JSON-LD structured data to the homepage when it has none |
| `AGENT_ENDPOINT` | `true` | The MCP agent endpoint at `/_agent/mcp` |
| `WEBMCP` | `false` | Register the agent tools for in-browser agents (Chrome WebMCP) |
| `PRERENDER` / `PRERENDER_TTL` | `true` / `21600` | Render JavaScript-only pages for AI bots (needs the `BROWSER` binding) |

Secrets for AI visibility: `DATAFORSEO_LOGIN` + `DATAFORSEO_PASSWORD` (all six engines from one account), or any of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `PERPLEXITY_API_KEY`. Optional extra engines: `XAI_API_KEY` (Grok, web search) and `DEEPSEEK_API_KEY` (DeepSeek). Alerts to Slack/Teams/Zapier: `ALERT_WEBHOOK`. Email: `RESEND_API_KEY` + `EMAIL_FROM` (or a `MAILER` service binding).

Bot groups: **on-demand** (an assistant fetching a page for a user right now: ChatGPT-User, Claude-User, Perplexity-User, MistralAI-User, DuckAssistBot, Meta-ExternalFetcher), **search** (answer-engine indexes: OAI-SearchBot, Claude-SearchBot, PerplexityBot, YouBot) and **training** (GPTBot, ClaudeBot, anthropic-ai, CCBot, Bytespider, Amazonbot, Meta-ExternalAgent, cohere-ai, Diffbot, Timpibot). The full list lives in [`src/bots.ts`](src/bots.ts).

### Origin is a Worker

If your site itself runs on Workers or Pages in the same account, connect it with a service binding instead of a URL:

```toml
routes = [{ pattern = "example.com", custom_domain = true }]

[vars]
ORIGIN_MODE = "proxy"
ORIGIN_URL = "https://example.com"

[[services]]
binding = "ORIGIN_SERVICE"
service = "your-site-worker"
```

twinpage.dev runs exactly like this: see [`deploy/twinpage.dev.toml`](deploy/twinpage.dev.toml).

## Dashboard and API

`/_twinpage` (token-protected; never passed to your origin, never logged):

- AI bot visits for 7, 30 or 90 days, with the change against the previous period
- daily chart by bot group, visits by bot, top pages read by AI
- **View as AI**: any path, the human page next to its twin, with token counts
- **Setup check**: origin, sitemap, llms.txt, database, last bot seen

- **Visits from AI answers** (ChatGPT, Perplexity, Gemini, Claude, Copilot… as daily totals) and **the loop** per page: read by AI bots → cited in answers → visited from AI
- **AI visibility** on ChatGPT, Claude, Gemini, Perplexity, Google AI Overviews and Google AI Mode: suggested questions, AI search volume, competitors and share of voice, sentiment, wrong-fact alerts, citation gaps by source type with actions, and "How to win" steps per question
- **AI readiness score**, **AI bot access** (block bots, Content Signals, WebMCP, market), **fact sheet** + Google Business Profile check, **enquiries from AI agents**, and a **PDF report** (white-label on the Agency plan)

### API

Everything the dashboard shows is JSON at `/_twinpage/api/*`, authenticated with `Authorization: Bearer <DASHBOARD_TOKEN>` (or the dashboard cookie). `?range=7d|30d|90d` where it applies.

| Endpoint | |
|---|---|
| `GET summary`, `bots`, `pages`, `daily` | AI bot traffic |
| `GET ai-visits`, `loop` | Visits from AI answers; per-page read → cited → visited |
| `GET visibility` | Questions × engines, rates, share of voice, citation gaps, sentiment |
| `POST visibility/prompts` `{prompt}` · `DELETE visibility/prompts/:id` | Track / stop tracking a question |
| `POST visibility/run` `{prompt_id}` | Check a question now (streams; 10-minute cooldown per engine) |
| `POST visibility/suggest` · `POST visibility/recommend` `{prompt_id}` | Suggested questions · "How to win" steps |
| `POST visibility/competitors` `{name}` · `DELETE visibility/competitors/:id` | Competitors |
| `GET/PUT facts` · `POST profile-check` `{query?}` | Fact sheet · Business Profile check |
| `GET readiness` · `GET report?range=30d` | AI readiness score · PDF report |
| `GET leads` · `GET/POST settings` | Agent enquiries · reports, bot access, market (hosted) |
| `GET preview?path=/x` · `GET setup` | View as AI · setup check |

### Agent endpoint

AI agents can use your business, not just read it: `POST /_agent/mcp` is an MCP server (Streamable HTTP) with `get_business_facts`, `search_site`, `read_page`, `ask` and `contact` (sends you an enquiry, max 20 a day). `GET /_agent/ask?q=` answers one question as JSON; `/.well-known/mcp.json` lets agents find it. Add it to Claude or any MCP client as `https://yoursite.com/_agent/mcp`.

## Privacy

Per AI or search-bot request Twinpage stores: time, bot name/vendor/group, **path without query string**, status, response size, tokens and country (`cf.country`). **No IP addresses, no user agents, no cookies, no query strings.** Asset fetches (CSS, JS, images) are not logged. Rows are deleted after **90 days** by a daily cron. People are not logged at all unless `LOG_HUMANS=true`, and then only as one counter per day.

## Development

```bash
pnpm test
```

Runs 110+ tests inside the real Workers runtime (`@cloudflare/vitest-pool-workers`). To try it locally in front of any public site (use proxy mode locally; route mode needs a real Cloudflare route):

```bash
npx wrangler dev --var ORIGIN_MODE:proxy --var ORIGIN_URL:https://example.com
```

then `curl -A GPTBot http://localhost:8787/` and open `http://localhost:8787/` in a browser.

### Add a bot

Bots live in one file, [`src/bots.ts`](src/bots.ts). Add a row with the vendor's documented user-agent token and category, then run the tests. Please link the vendor's documentation in your PR. Don't add robots.txt-only tokens like `Google-Extended`; they never appear in a User-Agent header.

## License

MIT
