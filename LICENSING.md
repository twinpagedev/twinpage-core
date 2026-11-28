# Licensing

Twinpage core is open source under two OSI-approved licenses. Every source file says which one in its first line (`SPDX-License-Identifier`).

| Part | License | Files |
|---|---|---|
| **Edge engine**: bot detection, markdown twins, `llms.txt`, robots/content signals, structured data, pre-rendering, agent endpoints, logging | **MIT** ([LICENSE-MIT](LICENSE-MIT)) | `packages/worker/src/*.ts` except those listed below, `packages/worker/src/transform/` |
| **Dashboard and AI visibility**: `/_twinpage` dashboard, AI answer tracking, competitors, fact sheet, weekly reports, PDF, prospect reports, Reddit, referrals, webhooks, email | **AGPL-3.0-only** ([LICENSE-AGPL](LICENSE-AGPL)) | `packages/worker/src/dashboard/`, `packages/worker/src/visibility/`, `report.ts`, `pdf.ts`, `pitch.ts`, `reddit.ts`, `facts.ts`, `referrals.ts`, `webhook.ts`, `email.ts` |

What this means in practice:

- **Running it for your own sites** (or your company's): do whatever you like.
- **Reusing the engine** in your own project: MIT, keep the notice.
- **Offering a modified dashboard to other people over a network** (e.g. as a hosted service): AGPL applies, so you must publish your modified source under the AGPL.
- The Worker as deployed includes both parts, so a deployed build as a whole is covered by the AGPL.

The hosted service at [twinpage.dev](https://twinpage.dev) (accounts, billing, one-step onboarding, agency multi-site, managed AI checks) is a separate, private codebase built on this core.

Not legal advice. Questions: hello@twinpage.dev
