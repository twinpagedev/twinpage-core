// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The dashboard: one self-contained HTML page, no framework, no external
 * requests (§6.5). All data comes from /_twinpage/api/* and is rendered with
 * textContent only, because bot names and paths are attacker-controlled.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const GHOST = `<g transform="rotate(-8 51 50)"><path d="M30 14 H64 L86 34 V70 C86 77 81 80 76 77 C71 74 67 75 63 80 C59 86 51 86 47 80 C44 75 39 75 35 80 C31 85 22 84 19 77 C17 73 16 71 16 67 V28 C16 20 22 14 30 14 Z" fill="#FBF1E8"/><path d="M64 14 L86 34 L73 35 C67.5 35.5 64.5 32.5 64.5 27 Z" fill="#ECD2C2"/><ellipse cx="41" cy="51" rx="3.6" ry="5" fill="#141414"/><ellipse cx="60" cy="51" rx="3.6" ry="5" fill="#141414"/><circle cx="31" cy="61" r="4" fill="#FF86AC"/><circle cx="70" cy="61" r="4" fill="#FF86AC"/></g>`;
/** The mark: orange tile with the page mascot. */
export const LOGO = `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="tpg" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#FF7A2A"/><stop offset=".3" stop-color="#F4521D"/><stop offset=".68" stop-color="#E33C13"/><stop offset="1" stop-color="#EE4A18"/></linearGradient></defs><rect width="100" height="100" rx="28" fill="url(#tpg)"/><g transform="translate(13 12) scale(.75)">${GHOST}</g></svg>`;
/** Mark + wordmark ("twinpage."). */
export const BRAND = `${LOGO}<span>twinpage<span class="dotc">.</span></span>`;
const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="28" fill="#F4521D"/><g transform="translate(13 12) scale(.75)">${GHOST}</g></svg>`;

/** Stroke icons (24px grid, currentColor). */
const ic = (d: string, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  chat: '<path d="M20.5 12a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1-4.4A8.5 8.5 0 1 1 20.5 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3.5"/><path d="M12 8V4.5M9.5 14h.01M14.5 14h.01"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2l-5.6 5.6a1.8 1.8 0 0 0 2.5 2.5l5.6-5.6a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.3-.4-.4-2.3z"/>',
  grow: '<path d="M3.5 17 9 11.5l4 4 7.5-7.5"/><path d="M14.5 8h6v6"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>',
  sites: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9h17M8 14h3"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7M12 17h.01"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.7 5.4 3.7 8.5s-1.2 5.9-3.7 8.5c-2.5-2.6-3.7-5.4-3.7-8.5s1.2-5.9 3.7-8.5z"/>',
  bars: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  cursor: '<path d="m4 4 7 16 2.2-6.8L20 11z"/>',
  loop: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.7 3.2 8 7.5 9.5 4.3-1.5 7.5-4.8 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  page: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  facts: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 13l2 2 4-4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
  thread: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8.5 10h.01M12 10h.01M15.5 10h.01"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  check: '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4.5 18h.01"/>',
  download: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9.5 14.5 12 17l2.5-2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  out: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/>',
};
export const icon = (k: keyof typeof ICONS, size = 18) => ic(ICONS[k], size);
const hi = (k: keyof typeof ICONS, tone = "") => `<span class="hi${tone ? " " + tone : ""}">${icon(k, 16)}</span>`;

const CSS = `
:root{color-scheme:light;
--bg:#F3EDE7;--panel:#FBF9F7;--surface:#FFFFFF;--surface-2:#F7F2ED;--sunk:#FBF9F7;--line:#EEE7E0;--line-2:#E6DED6;--line-3:#F3EDE7;
--text:#1A1A1A;--text-2:#5F554E;--text-3:#7A6F67;
--accent:#C2410C;--accent-ink:#FFFFFF;--brand:#F4521D;--tint:#FFE8DD;--tint-2:#FFF3EA;--ink:#2A2523;
--s-on-demand:#F4521D;--s-search:#2A2523;--s-training:#FFC7AA;--s-other:#FF86AC;
--good:#1F6B43;--good-bg:#E3F2E8;--bad:#A3204F;--bad-bg:#FFEEF3;--warn:#9A3412;--warn-bg:#FFF1EA;
--mono:"JetBrains Mono",ui-monospace,"SF Mono","Cascadia Code",Menlo,Consolas,monospace;
--sans:"Plus Jakarta Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--text);font:500 15px/1.5 var(--sans);-webkit-font-smoothing:antialiased}
a{color:inherit}
.app{display:flex;flex-wrap:wrap;min-height:100vh}
.side{flex:1 1 240px;max-width:264px;padding:22px 16px;display:flex;flex-direction:column;gap:18px}
.side .brand{padding:0 10px;text-decoration:none}
.site-pill{display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--line-2);background:var(--sunk);border-radius:14px;text-decoration:none}
.site-pill .fav{flex:none;width:36px;height:36px;border-radius:10px;background:var(--tint);border:1px solid #F8CDB8;color:var(--accent);display:grid;place-items:center}
.site-pill b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.site-pill small{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--text-2)}
.tabs{display:flex;flex-direction:column;gap:3px}
.tabs button,.side .lnk{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:12px;height:44px;padding:0 14px;border-radius:12px;color:var(--text-2);font-size:15px}
.tabs button:hover,.side .lnk:hover{background:rgb(255 255 255 / .55);color:var(--text)}
.tabs button[aria-selected="true"]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:0 1px 2px rgb(60 30 10 / .06),0 0 0 1px #ECE4DC}
.tabs button[aria-selected="true"] svg{color:var(--brand)}
.tabs button:focus-visible,.side .lnk:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.side .more{border-top:1px solid var(--line-2);padding-top:14px;display:flex;flex-direction:column;gap:3px}
.shell{flex:999 1 560px;min-width:0;padding:12px 12px 12px 0;display:flex}
.panel{flex:1;min-width:0;background:var(--panel);border-radius:22px;box-shadow:0 0 0 1px #ECE4DC,0 8px 30px rgb(60 30 10 / .05);display:flex;flex-direction:column}
.topbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:16px 28px}
.topbar .right{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.wrap{padding:8px 28px 40px;display:flex;flex-direction:column;gap:18px}
.title h1{margin:0;font-size:30px;font-weight:700;letter-spacing:-.03em}.title p{margin:4px 0 0;font-size:16px;color:var(--text-2)}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:9px;font-weight:800;font-style:italic;letter-spacing:-.04em;font-size:20px;color:var(--text)}
.brand .dotc{color:var(--brand)}
.logo{width:28px;height:28px;flex:none}
.brand .host{color:var(--text-3);font-family:var(--mono);font-weight:400;font-style:normal;letter-spacing:0;font-size:13px}
.right{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.live{display:flex;align-items:center;gap:10px;height:40px;padding:0 14px;border-radius:999px;background:var(--surface);border:1px solid var(--line-2);color:var(--text-2);font-size:14px;font-weight:600}
.live.on{background:#EAF5EE;border-color:#D6EBDE;color:var(--good)}
.dot{width:8px;height:8px;border-radius:50%;background:#C9BFB7}
.dot.on{background:#2E8B57;box-shadow:0 0 0 4px #D6EBDE}
.seg{display:inline-flex;background:#F1EBE5;border-radius:12px;padding:3px}
.seg button{all:unset;cursor:pointer;font:500 14px var(--sans);color:var(--text-2);height:38px;min-width:46px;text-align:center;line-height:38px;padding:0 12px;border-radius:9px}
.seg button[aria-pressed=true]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:0 0 0 1px var(--line-2)}
.seg button:focus-visible,.btn:focus-visible,.icon-btn:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:20px;padding:22px 24px}
.card h2{margin:0;font-size:18px;font-weight:700;letter-spacing:-.02em;color:var(--text);display:flex;align-items:center;gap:10px}
.hi{flex:none;width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--tint);color:var(--accent)}
.hi.ink{background:#EFE9E4;color:var(--ink)}.hi.good{background:var(--good-bg);color:var(--good)}.hi.pink{background:var(--bad-bg);color:var(--bad)}.hi.blue{background:#EEF3FB;color:#2B4C7E}.hi.dark{background:var(--text);color:#fff}
.card .head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:14px}
.kpi{display:flex;flex-direction:column;gap:14px;text-decoration:none;border-radius:18px;padding:20px 22px}
.kpi .label{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:600;color:var(--text)}
.kpi .num{font:700 36px/1 var(--sans);letter-spacing:-.04em;font-variant-numeric:tabular-nums;display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.kpi .sub{font-size:13px;color:var(--text-2)}
.delta{font:600 14px var(--sans);letter-spacing:0;color:var(--text-2)}
.delta.up{color:var(--good)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:14px}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--text-2)}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{width:10px;height:10px;border-radius:50%;display:inline-block}
.chart{position:relative;height:240px}
.chart svg{width:100%;height:100%;display:block;overflow:visible}
.chart .axis{fill:var(--text-3);font:12px var(--sans)}
.chart .grid{stroke:#EEE6DE;stroke-width:1.5;stroke-dasharray:4 4}
.chart .col:hover .hit{fill:rgb(60 30 10 / .04)}
.tip{position:absolute;pointer-events:none;background:var(--surface);border-radius:14px;padding:12px 14px;font:13px var(--sans);min-width:170px;opacity:0;transition:opacity .08s;box-shadow:0 0 0 1px #ECE4DC,0 10px 30px rgb(60 30 10 / .12);z-index:2}
.tip .row{display:flex;justify-content:space-between;gap:16px;color:var(--text-2)}.tip .row b{color:var(--text);font-weight:600}
.tip .t{color:var(--text);font-weight:700;margin-bottom:6px}
table{width:100%;border-collapse:collapse}
th{font-weight:600;font-size:12px;color:var(--text-2);text-align:left;padding:11px 10px;text-transform:uppercase;letter-spacing:.04em;background:var(--surface-2)}
th:first-child{border-radius:11px 0 0 11px}th:last-child{border-radius:0 11px 11px 0}
td{padding:12px 10px;border-bottom:1px solid var(--line-3);vertical-align:middle}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.n{font-weight:700}
td.muted{color:var(--text-2);font-size:13.5px}
.botname{display:flex;align-items:center;gap:10px;font-weight:600}
.vendor{color:var(--text-2);font-size:13.5px;font-weight:500}
.badge{display:inline-flex;align-items:center;gap:6px;font:600 13px var(--sans);padding:4px 10px;border-radius:999px;background:var(--surface-2);color:var(--text-2);white-space:nowrap}
.path{text-decoration:none;font-family:var(--mono);font-size:13.5px;display:block;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.path:hover{color:var(--accent)}
.bar{height:6px;border-radius:99px;background:var(--brand);margin-top:7px}
.empty{color:var(--text-2);font-size:14px;padding:22px 0;text-align:center}
.empty code,.code{font-family:var(--mono);font-size:13px;background:var(--surface-2);border:1px solid var(--line);border-radius:7px;padding:2px 7px;color:var(--text)}
.preview-form{display:flex;gap:10px;flex-wrap:wrap}
.field{flex:1 1 260px;display:flex;align-items:center;gap:8px;background:var(--sunk);border:1px solid var(--line-2);border-radius:12px;padding:0 14px;font-size:15px;min-width:0;min-height:46px}
.field .pre{color:var(--text-3);font-family:var(--mono);font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
.field input{all:unset;flex:1;padding:11px 0;color:var(--text);min-width:0}
.field input::placeholder{color:var(--text-3)}
.btn{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--accent);color:var(--accent-ink);font:600 15px var(--sans);min-height:46px;padding:0 18px;border-radius:12px;white-space:nowrap}
.btn:hover{background:#A8380A}
.btn.dark{background:var(--text)}.btn.dark:hover{background:#000}
.btn.ghost{background:var(--surface);color:var(--text);border:1px solid var(--line-2);font-weight:600;min-height:40px;padding:0 14px;font-size:14px}
.btn.ghost:hover{background:var(--sunk)}
.split{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));gap:14px;margin-top:16px}
.pane{border-radius:16px;overflow:hidden;background:var(--surface-2);padding:5px;display:flex;flex-direction:column;min-width:0}
.pane .bar2{display:flex;justify-content:space-between;align-items:center;padding:6px 8px 10px;font-size:14px;color:var(--text-2);gap:8px;flex-wrap:wrap}
.pane .bar2 b{color:var(--text);font-weight:600}
.pane iframe{border:1px solid var(--line);border-radius:12px;width:100%;height:460px;background:#fff}
.pane pre{margin:0;padding:18px 20px;height:460px;overflow:auto;font:13px/1.75 var(--mono);color:#EFE6DD;background:#1C1A19;border-radius:12px;white-space:pre-wrap;word-break:break-word}
.savings{font-weight:700;color:var(--good)}
.checks{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:0 24px}
.checks li{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px solid var(--line-3)}
.ic{width:28px;height:28px;border-radius:9px;display:inline-grid;place-items:center;font:800 13px var(--sans);flex:none}
.ic.ok{background:var(--good-bg);color:var(--good)}.ic.bad{background:var(--warn-bg);color:var(--warn)}.ic.na{background:#F1EBE5;color:var(--text-2)}
.checks .k{font-weight:600}.checks .v{color:var(--text-2);font:13px var(--mono);word-break:break-all}
.vis-rates{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:16px}
.vis-rate{border:1px solid var(--line);border-radius:16px;padding:14px 16px;background:var(--sunk)}
.vis-rate .label{font-size:14px;font-weight:600}
.vis-rate .num{font:700 28px/1.1 var(--sans);letter-spacing:-.03em;margin-top:6px}
.vis-rate .sub{font-size:13px;color:var(--text-2);margin-top:4px}
.vcell{display:inline-block;font:700 13px var(--sans);white-space:nowrap;padding:4px 9px;border-radius:8px;background:#F1EBE5;color:var(--text-2)}
.vcell.yes{background:var(--good-bg);color:var(--good)}.vcell.tone-positive{background:transparent;padding:0;color:var(--good);font-weight:600;white-space:normal}.vcell.tone-neutral{background:transparent;padding:0;color:var(--text-2);font-weight:600;white-space:normal}.vcell.tone-negative{background:transparent;padding:0;color:var(--bad);font-weight:600;white-space:normal}.vcell.no{background:transparent;padding:0;font-weight:500;color:var(--text-2)}.vcell.err{background:var(--bad-bg);color:var(--bad)}
.vq{max-width:420px;font-weight:600}
#vis-table td,#vis-table th,#vis-sov td,#vis-sov th{padding-right:14px;vertical-align:top}
#vis-sov th small{display:block;font-weight:500;text-transform:none;letter-spacing:0;color:var(--text-3)}
.vq details summary{cursor:pointer;color:var(--text-2);font-size:13px;margin-top:4px;font-weight:500}
.vq details p{font-size:13.5px;color:var(--text-2);margin:6px 0 0;line-height:1.55;font-weight:500}
.icon-btn{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:8px;color:var(--text);font:600 14px var(--sans);min-height:40px;padding:0 14px;border:1px solid var(--line-2);border-radius:12px;background:var(--surface);white-space:nowrap}
.icon-btn:hover{background:var(--sunk)}
.icon-btn.dark{background:var(--text);color:#fff;border-color:var(--text)}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;align-items:center;font-size:14px;color:var(--text-2)}
.chip{display:inline-flex;align-items:center;font:600 13.5px var(--sans);border-radius:999px;padding:6px 12px;color:var(--text);background:var(--surface-2);border:1px solid transparent}
.note{color:var(--text-2);font-size:14px;margin:0;line-height:1.55}
.vis-sub{font-size:16px;font-weight:700;margin:26px 0 10px;color:var(--text)}
.chip.you{background:var(--tint);color:var(--accent)}
button.chip{cursor:pointer}
button.chip:hover{border-color:var(--line-2)}
.trend{margin:-4px 0 16px}.trend svg{width:100%;height:auto;max-height:150px;display:block}
.brief{white-space:pre-wrap;font:13px/1.55 var(--mono);max-height:420px;overflow:auto;margin:8px 0 0;background:var(--surface-2);padding:14px;border-radius:12px}
[hidden],[data-tab][hidden]{display:none!important}
details.menu{position:relative;display:inline-block}details.menu>summary{list-style:none;cursor:pointer}details.menu>summary::-webkit-details-marker{display:none}
details.menu[open]>div{position:absolute;right:0;z-index:5;background:var(--surface);border-radius:14px;box-shadow:0 0 0 1px var(--line-2),0 12px 30px rgb(60 30 10 / .14);padding:6px;display:flex;flex-direction:column;gap:2px;min-width:200px}
details.menu[open]>div .icon-btn{border:0;justify-content:flex-start;width:100%}
.recs{margin-top:10px;padding:12px 14px;border-radius:12px;background:var(--surface-2);font-size:13.5px;color:var(--text-2)}.recs ol{margin:6px 0 0;padding-left:18px}.recs li{margin:4px 0}
.facts-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px 14px;margin-top:14px}
.fl{display:flex;flex-direction:column;gap:6px;font-size:13.5px;font-weight:600;color:var(--text-2)}
.fl input,.fl textarea,.fl select{font:500 15px var(--sans);color:var(--text);background:var(--sunk);border:1px solid var(--line-2);border-radius:11px;padding:11px 12px}
.chip.off{background:var(--bad-bg);color:var(--bad);text-decoration:line-through}
.chip button{all:unset;cursor:pointer;margin-left:8px;color:var(--text-3)}
.gaps{list-style:none;margin:0;padding:0}
.gaps li{padding:12px 0;border-bottom:1px solid var(--line-3);font-size:14.5px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.gaps .d{font-weight:600}.gaps .m{color:var(--text-2);font-size:13.5px}
#av-sources{display:flex;flex-direction:column;gap:12px;align-items:stretch}.srcrow{width:100%}.srchead{display:flex;justify-content:space-between;font-weight:600;font-size:14.5px}.srcrow .bar{height:8px}
.sugg li{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line-3);font-size:14.5px}
#next-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px}
#next-list li{flex-direction:column;align-items:flex-start;gap:8px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
#next-list li.done{background:#F6FAF7;border-color:#DDEEE3}
#next-list li .icon-btn{margin-left:0!important;background:var(--accent);color:#fff;border-color:var(--accent)}
.progress{display:flex;align-items:center;gap:12px;font-size:14px;color:var(--text-2);font-weight:600}
.progress i{display:block;width:120px;height:8px;border-radius:99px;background:#F1EBE5;overflow:hidden}.progress i b{display:block;height:8px;background:var(--brand);border-radius:99px}
.wrap[style*="max-width"]{margin:0 auto;padding-top:28px}
/* account app */
.center{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;padding:48px 16px}
.center .brand{font-size:26px}.center .logo{width:36px;height:36px}
.authcard{width:100%;max-width:460px;background:var(--surface);border:1px solid var(--line);border-radius:24px;box-shadow:0 12px 40px rgb(60 30 10 / .06);padding:32px;display:flex;flex-direction:column;gap:18px}
.authcard h1,.page-h h1{margin:0;font-size:28px;font-weight:700;letter-spacing:-.03em}
.authcard p{margin:0;color:var(--text-2);line-height:1.55}
.authcard label.lbl{display:flex;flex-direction:column;gap:8px;font-size:14px;font-weight:600}
.authcard input[type=email]{font:500 16px var(--sans);height:50px;padding:0 14px;border-radius:12px;border:1px solid var(--line-2);background:var(--sunk);color:var(--text)}
.authcard .btn{min-height:50px;font-size:16px}
.mailic{width:52px;height:52px;border-radius:16px;background:var(--tint);color:var(--accent);display:grid;place-items:center}
.spin{width:28px;height:28px;border-radius:50%;border:3px solid #FFE0D1;border-top-color:var(--brand);animation:tpspin .9s linear infinite;flex:none}
@keyframes tpspin{to{transform:rotate(360deg)}}
.apphead{max-width:1120px;margin:0 auto;padding:22px 24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px}
.appmain{max-width:1120px;margin:0 auto;padding:8px 24px 56px;display:flex;flex-direction:column;gap:22px}
.page-h{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap}.page-h p{margin:6px 0 0;color:var(--text-2);font-size:16px}
.sitegrid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px}
.sitecard{background:var(--surface);border:1px solid var(--line);border-radius:20px;padding:20px;display:flex;flex-direction:column;gap:16px}
.sitecard .top{display:flex;align-items:center;gap:12px}.sitecard .fav{flex:none;width:42px;height:42px;border-radius:12px;background:var(--tint);color:var(--accent);display:grid;place-items:center;font-weight:800;font-size:17px}
.sitecard .h{font-weight:700;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600}.st.ok{color:var(--good)}.st.wait{color:var(--warn)}.st.off{color:var(--text-2)}
.st i{width:7px;height:7px;border-radius:50%;background:currentColor}
.minis{display:grid;grid-template-columns:1fr 1fr;gap:10px}.mini{background:var(--sunk);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--text-2)}.mini b{font-size:22px;color:var(--text);letter-spacing:-.03em}
.sitecard .acts{display:flex;gap:8px;flex-wrap:wrap}.sitecard .acts>*{flex:1}
.addcard{all:unset;box-sizing:border-box;cursor:pointer;border:2px dashed #DCD2C9;border-radius:20px;padding:20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:210px;color:var(--text-2);text-align:center}
.addcard:hover{border-color:var(--brand)}.addcard b{color:var(--text)}
.addcard .plus{width:46px;height:46px;border-radius:14px;background:var(--surface);border:1px solid var(--line-2);color:var(--accent);display:grid;place-items:center}
.connect{max-width:820px;width:100%;margin:0 auto;background:var(--surface);border:1px solid var(--line);border-radius:24px;box-shadow:0 12px 40px rgb(60 30 10 / .05);padding:30px;display:flex;flex-direction:column;gap:18px}
.connect h2{margin:0;font-size:26px;font-weight:700;letter-spacing:-.03em}
.stepper{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.stepper li{display:flex;flex-direction:column;gap:8px;font-size:14px;font-weight:600;color:var(--text-2)}
.stepper li::before{content:"";height:6px;border-radius:99px;background:var(--line-2)}
.stepper li.on,.stepper li.done{color:var(--text)}.stepper li.on::before,.stepper li.done::before{background:var(--brand)}
.dnsrec{border:1px solid var(--line);border-radius:16px;overflow:hidden}.dnsrec td,.dnsrec th{padding:12px 16px}
.watch{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:14px;background:#FFF8F3;border:1px solid #FBD9C6}
.watch.ok{background:#F6FAF7;border-color:#DDEEE3}
.cfbox{border:1px solid var(--line);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
footer{color:var(--text-3);font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:4px}
.sr{position:absolute;display:block;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
@media (max-width:820px){.side{max-width:none;padding:16px}.tabs{flex-direction:row;flex-wrap:wrap}.tabs button{height:40px}.side .more{display:none}.shell{padding:0 8px 8px}.topbar,.wrap{padding-left:16px;padding-right:16px}.card{padding:18px}}
`;

export const SCRIPT = String.raw`
const $ = (s, el = document) => el.querySelector(s);
const CATS = [["on-demand","Answering now"],["search","Search index"],["training","Training"],["other","Tools (.md)"]];
const nf = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const fmt = (n) => (n == null ? "–" : n < 10000 ? Number(n).toLocaleString("en") : nf.format(n));
const ago = (ts) => { if (!ts) return "never"; const s = Math.max(0, (Date.now() - ts) / 1000);
  return s < 60 ? Math.floor(s) + "s ago" : s < 3600 ? Math.floor(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago"; };
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === "class" ? (e.className = v) : k === "text" ? (e.textContent = v) : e.setAttribute(k, v);
  for (const c of kids) if (c != null) e.append(c); return e; };
const svg = (tag, attrs = {}) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
async function api(p) { const r = await fetch("/_twinpage/api/" + p, { credentials: "same-origin" });
  if (r.status === 401) { location.reload(); throw new Error("auth"); } return r.json(); }

let range = (() => { try { return localStorage.getItem("tp-range") || "30d"; } catch { return "30d"; } })();

function renderSummary(s) {
  $("#k-visits").textContent = fmt(s.visits);
  const d = $("#k-delta");
  if (s.change == null) { d.textContent = s.visits ? "new" : ""; d.className = "delta" + (s.visits ? " up" : ""); }
  else { const pct = Math.round(s.change * 100);
    d.textContent = s.change >= 9 ? Math.floor(s.change + 1) + "×" : (pct >= 0 ? "+" : "") + pct + "%"; d.className = "delta" + (pct > 0 ? " up" : ""); }
  $("#k-prev").textContent = "vs " + fmt(s.previous) + " previous " + s.range;
  $("#k-twins").textContent = fmt(s.twins);
  $("#k-tokens").textContent = fmt(s.tokens);
  $("#k-bots").textContent = fmt(s.bots);
  $("#k-pages").textContent = fmt(s.pages);
  $("#k-search").textContent = fmt(s.searchEngineVisits);
  const live = $("#live"); const fresh = s.lastSeen && Date.now() - s.lastSeen.ts < 86400000;
  live.querySelector(".dot").className = "dot" + (fresh ? " on" : ""); live.className = "live" + (fresh ? " on" : "");
  live.querySelector("span:last-child").textContent = s.lastSeen ? "Last AI visit " + ago(s.lastSeen.ts) + " · " + (s.lastSeen.bot || "direct .md") : "no AI visits yet";
}

function renderChart(days, empty) {
  const box = $("#chart"); box.replaceChildren(); const tip = $("#tip"); tip.style.opacity = 0;
  if (empty) { box.append(el("div", { class: "empty" }, "No AI visits in this range yet. Test it: ", el("code", { text: "curl -A GPTBot " + location.origin + "/" }))); box.style.height = "auto"; return; }
  box.style.height = "";
  const W = box.clientWidth || 800, H = 240, L = 34, B = 22, T = 8;
  const totals = days.map((d) => CATS.reduce((a, [k]) => a + d[k], 0));
  const max = Math.max(1, ...totals); const step = niceStep(max); const top = Math.ceil(max / step) * step;
  const s = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "AI visits per day, stacked by bot category" });
  for (let v = 0; v <= top; v += step) { const y = T + (H - B - T) * (1 - v / top);
    s.append(svg("line", { class: "grid", x1: L, x2: W, y1: y, y2: y }));
    const t = svg("text", { class: "axis", x: L - 8, y: y + 4, "text-anchor": "end" }); t.textContent = fmt(v); s.append(t); }
  const n = days.length, slot = (W - L) / n, bw = Math.max(3, Math.min(28, slot * 0.62));
  days.forEach((d, i) => {
    const g = svg("g", { class: "col" }); const x = L + i * slot + (slot - bw) / 2;
    g.append(svg("rect", { class: "hit", x: L + i * slot, y: T, width: slot, height: H - B - T, fill: "transparent" }));
    let y = H - B; const segs = CATS.filter(([k]) => d[k] > 0);
    segs.forEach(([k], j) => { const h = (H - B - T) * (d[k] / top); const gap = j > 0 ? 2 : 0; const hh = Math.max(1, h - gap);
      const yTop = y - h; const isTop = j === segs.length - 1; const r = isTop ? Math.min(4, bw / 2, hh) : 0;
      g.append(svg("path", { d: roundedTop(x, yTop, bw, hh, r), fill: "var(--s-" + k + ")" })); y = yTop; });
    if (i === 0 || i === n - 1 || (n > 10 && i === Math.floor(n / 2))) {
      const t = svg("text", { class: "axis", x: x + bw / 2, y: H - 4, "text-anchor": i === 0 ? "start" : i === n - 1 ? "end" : "middle" });
      t.textContent = d.date.slice(5); s.append(t); }
    g.addEventListener("mouseenter", () => {
      tip.replaceChildren(el("div", { class: "t", text: d.date + " · " + fmt(totals[i]) + " visits" }),
        ...CATS.map(([k, label]) => el("div", { class: "row" }, el("span", {}, el("i", { class: "sw", style: "background:var(--s-" + k + ")" }), " " + label), el("b", { text: fmt(d[k]) }))));
      const bx = box.getBoundingClientRect(); const px = (x / W) * bx.width;
      tip.style.left = Math.min(Math.max(0, px - 75), bx.width - 170) + "px"; tip.style.top = "-6px"; tip.style.opacity = 1; });
    g.addEventListener("mouseleave", () => (tip.style.opacity = 0));
    s.append(g);
  });
  box.append(s);
  // table view for screen readers
  const tbl = el("table", { class: "sr" }, el("tr", {}, el("th", { text: "Date" }), ...CATS.map(([, l]) => el("th", { text: l }))));
  days.forEach((d) => tbl.append(el("tr", {}, el("td", { text: d.date }), ...CATS.map(([k]) => el("td", { text: String(d[k]) })))));
  box.append(tbl);
}
function niceStep(max) { const raw = max / 3; const p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
function roundedTop(x, y, w, h, r) { return "M" + x + "," + (y + h) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y + "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h) + "Z"; }

const catLabel = Object.fromEntries(CATS);
function renderBots(rows) {
  const tb = $("#bots tbody"); tb.replaceChildren();
  if (!rows.length) { tb.append(el("tr", {}, el("td", { class: "empty", colspan: "4", text: "No bots yet." }))); return; }
  for (const r of rows) tb.append(el("tr", {},
    el("td", {}, el("div", { class: "botname" }, el("i", { class: "sw", style: "background:var(--s-" + r.category + ")" }), el("span", {}, r.bot, el("div", { class: "vendor", text: r.vendor })))),
    el("td", {}, el("span", { class: "badge", text: catLabel[r.category] || r.category })),
    el("td", { class: "n", text: fmt(r.visits) }),
    el("td", { class: "n muted", text: ago(r.last) })));
}
function renderPages(rows) {
  const tb = $("#pages tbody"); tb.replaceChildren();
  if (!rows.length) { tb.append(el("tr", {}, el("td", { class: "empty", colspan: "3", text: "No pages read yet." }))); return; }
  const max = Math.max(...rows.map((r) => r.visits));
  for (const r of rows.slice(0, 10)) {
    const link = el("a", { href: "#view", class: "path", title: r.path, text: r.path });
    link.addEventListener("click", (e) => { e.preventDefault(); $("#pv-path").value = r.path; preview(); $("#view").scrollIntoView({ behavior: "smooth" }); });
    tb.append(el("tr", {},
      el("td", {}, link, el("div", { class: "bar", style: "width:" + Math.max(4, (r.visits / max) * 100) + "%" })),
      el("td", { class: "n muted", text: r.bots + (r.bots === 1 ? " bot" : " bots") }),
      el("td", { class: "n", text: fmt(r.visits) })));
  }
}

async function preview() {
  let p = $("#pv-path").value.trim() || "/"; if (!p.startsWith("/")) p = "/" + p; $("#pv-path").value = p;
  const out = $("#pv-out"); out.hidden = false;
  $("#pv-md").textContent = "Building twin…"; $("#pv-md-stats").textContent = ""; $("#pv-html-stats").textContent = ""; $("#pv-save").textContent = "";
  $("#pv-frame").src = p; $("#pv-open").href = p;
  try {
    const r = await api("preview?path=" + encodeURIComponent(p));
    if (r.error) { $("#pv-md").textContent = r.error; return; }
    if (r.markdown == null) {
      $("#pv-md").textContent = r.reason === "spa-skip" ? "This page renders with JavaScript and has almost no HTML text, so it is passed through unchanged (x-twinpage: spa-skip)." :
        r.reason === "redirect" ? "This path redirects to " + (r.location || "another URL") + ". Bots are sent there too." :
        "No twin: the origin answered " + r.status + " (" + (r.reason || r.served) + "), so it is passed through unchanged.";
      return;
    }
    $("#pv-md").textContent = r.markdown;
    $("#pv-md-stats").replaceChildren(el("b", { text: fmt(r.tokens) }), " tokens");
    if (r.sourceTokens) { $("#pv-html-stats").replaceChildren(el("b", { text: fmt(r.sourceTokens) }), " tokens of HTML");
      $("#pv-save").textContent = Math.round((1 - r.tokens / r.sourceTokens) * 100) + "% lighter"; }
  } catch (e) { $("#pv-md").textContent = "Preview failed: " + e.message; }
}

function check(li, state, k, v) { li.append(el("span", { class: "ic " + state, text: state === "ok" ? "✓" : state === "bad" ? "✕" : "–", "aria-label": state === "ok" ? "OK" : state === "bad" ? "Problem" : "Not yet" }),
  el("div", {}, el("div", { class: "k", text: k }), el("div", { class: "v", text: v }))); return li; }
async function renderSetup() {
  const s = await api("setup"); const ul = $("#checks"); ul.replaceChildren();
  const add = (st, k, v) => ul.append(check(el("li"), st, k, v));
  add("ok", "Worker is live", s.host + " · " + s.mode + " mode" + (s.originHost ? " → " + s.originHost : ""));
  add(s.origin.ok ? "ok" : "bad", "Origin reachable", s.origin.error || ("GET / → " + s.origin.status + (s.origin.html ? " text/html" : "")));
  add(s.sitemap.ok ? "ok" : "bad", "Sitemap found", s.sitemap.error || (s.sitemap.ok ? s.sitemap.urls + " URLs" : "no /sitemap.xml (llms.txt will list the homepage only)"));
  add(s.llms.error ? "bad" : "ok", "llms.txt live", s.llms.error || (s.llms.source === "origin" ? "your site's own /llms.txt is served" : "generated by Twinpage at /llms.txt"));
  add(s.database.ok ? "ok" : "bad", "Hit log (D1)", s.database.error || (fmt(s.database.rows) + " rows stored · 90-day retention"));
  add(s.lastBot && s.lastBot.ts ? "ok" : "na", "Last AI bot seen", s.lastBot && s.lastBot.ts ? (s.lastBot.bot || "direct .md") + " on " + s.lastBot.path + " · " + ago(s.lastBot.ts) : "waiting for the first one");
  add("ok", "Served to", s.serveTo.join(", ") + " · content-signal: " + s.contentSignal);
  try {
    const e = await api("settings");
    const li = check(el("li"), e.emailReports && e.emailConfigured ? "ok" : "na", "Weekly email report",
      !e.emailConfigured ? "email isn't set up on this Worker" : e.emailReports ? "Mondays, plus alerts when AI starts or stops naming you · to " + e.reportEmail : "off");
    if (e.canToggle && e.emailConfigured) {
      const b = el("button", { class: "icon-btn", type: "button", text: e.emailReports ? "Turn off" : "Turn on", style: "margin-left:auto" });
      b.addEventListener("click", async () => { try { await apiSend("settings", "POST", { emailReports: !e.emailReports }); } catch {} renderSetup(); });
      li.append(b);
    }
    ul.append(li);
  } catch {}
}

async function apiSend(p, method, body) {
  const r = await fetch("/_twinpage/api/" + p, { method, credentials: "same-origin", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
  return d;
}
function visCell(r) {
  if (!r) return el("span", { class: "vcell no", text: "not checked" });
  if (r.error) return el("span", { class: "vcell err", text: "error", title: r.error });
  if (r.model === "no-ai-overview") return el("span", { class: "vcell no", text: "no AI Overview shown" });
  const s = r.sentiment || {};
  const tone = (k) => s[k] ? " (" + s[k].s + ")" : "";
  const also = r.competitorsNamed && r.competitorsNamed.length ? el("div", { class: "vcell no", text: "also: " + r.competitorsNamed.map((n) => n + tone(n)).join(", ") }) : "";
  const youTone = s.You ? el("div", { class: "vcell tone-" + s.You.s, text: s.You.s + ": " + s.You.why }) : "";
  const wrong = r.wrongFacts && r.wrongFacts.length ? el("div", { class: "vcell tone-negative", title: r.wrongFacts.map((w) => "Says: " + w.claim + " · Actually: " + w.correct).join("\n"), text: "⚠ " + r.wrongFacts.length + " wrong fact" + (r.wrongFacts.length > 1 ? "s" : "") }) : "";
  const main = r.cited ? el("span", { class: "vcell yes", text: "★ cited" + (r.position ? " #" + r.position : "") + (r.mentioned ? " · named" : "") })
    : r.mentioned ? el("span", { class: "vcell yes", text: "● named" })
    : el("span", { class: "vcell no", text: "— not mentioned" });
  return el("div", {}, main, youTone, wrong, also);
}
const pct = (x) => x == null ? "–" : x + "%";
function toneCell(t) {
  if (!t || !(t.positive + t.neutral + t.negative)) return el("td", { class: "vcell no", text: "–" });
  const parts = [["positive", "tone-positive"], ["neutral", "tone-neutral"], ["negative", "tone-negative"]].filter(([k]) => t[k]).map(([k, c]) => el("span", { class: "vcell " + c, text: t[k] + " " + k + " " }));
  return el("td", { title: t.examples.map((x) => x.engine + ": " + x.why).join("\n") }, ...parts);
}
async function renderTrend() {
  const box = $("#vis-trend"); box.replaceChildren();
  let t; try { t = await api("visibility/trend?range=90d"); } catch { return; }
  if (t.length < 2) { box.append(el("p", { class: "note", text: "Trend appears after two weeks of checks." })); return; }
  const W = 600, H = 120, P = 24, xs = (i) => P + (i * (W - 2 * P)) / (t.length - 1), ys = (v) => H - P - ((v ?? 0) * (H - 2 * P)) / 100;
  const s = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Weekly share of AI answers that name or cite you" });
  for (const [k, color] of [["named", "var(--accent)"], ["cited", "#5aa7ff"]]) {
    s.append(svg("polyline", { fill: "none", stroke: color, "stroke-width": "2", points: t.map((w, i) => xs(i) + "," + ys(w.all ? w.all[k] : 0)).join(" ") }));
  }
  t.forEach((w, i) => { const tx = svg("text", { x: xs(i), y: H - 6, "text-anchor": "middle", "font-size": "10", fill: "var(--text-3)" }); tx.textContent = w.week.slice(5); s.append(tx); });
  box.append(el("div", { class: "vcell no", text: "Weekly: named (green) and cited (blue), % of all AI answers" }), s);
}
async function loadVisibility() {
  let v; try { v = await api("visibility"); } catch { return; }
  const msg = $("#vis-msg"); msg.textContent = "";
  const rates = $("#vis-rates"); rates.replaceChildren();
  if (!v.configured) {
    msg.textContent = v.offReason || "No AI engine is connected yet. Add DATAFORSEO_LOGIN + DATAFORSEO_PASSWORD (or ANTHROPIC_API_KEY, OPENAI_API_KEY, PERPLEXITY_API_KEY) to this Worker's secrets to start checking.";
  }
  { let m = 0, n = 0; for (const r of v.rates) if (r.mentionRate != null && r.checked) { m += r.mentionRate * r.checked / 100; n += r.checked; }
    const km = $("#k-mention"); if (km) { km.textContent = n ? Math.round((m / n) * 100) + "%" : "–"; $("#k-mention-sub").textContent = n ? "Named in " + Math.round(m) + " of " + n + " AI answers" : v.prompts.length ? "First checks run within the hour" : "Add questions to start checking"; } }
  for (const r of v.rates) rates.append(el("div", { class: "vis-rate" },
    el("div", { class: "label", text: r.label }),
    el("div", { class: "num", text: r.mentionRate == null ? "–" : r.mentionRate + "%" }),
    el("div", { class: "sub", text: (r.citeRate == null ? "–" : r.citeRate + "%") + " cited · " + (r.shown != null ? r.shown + " of " + r.checked + " searches had one" : r.checked + " answers") })));
  const head = $("#vis-table thead tr"); head.replaceChildren(el("th", { text: "Question" }), ...v.engines.map((e) => el("th", { text: e.label })), el("th"));
  const tb = $("#vis-table tbody"); tb.replaceChildren();
  if (!v.prompts.length) tb.append(el("tr", {}, el("td", { class: "empty", colspan: String(v.engines.length + 2), text: "No questions yet. Add the questions your customers ask an AI assistant." })));
  for (const p of v.prompts) {
    const q = el("td", { class: "vq" }, el("div", { text: p.prompt }));
    if (p.persona || p.city) q.append(el("div", { class: "vcell no", text: [p.persona ? "as " + p.persona : "", p.city ? "in " + p.city : ""].filter(Boolean).join(" · ") }));
    if (p.keyword && p.volume != null) q.append(el("div", { class: "vcell no", title: "Monthly AI searches for \u201c" + p.keyword + "\u201d (DataForSEO, " + "US)", text: "~" + p.volume + " AI searches/mo · \u201c" + p.keyword + "\u201d" }));
    const hist = el("details", {}, el("summary", { text: "history" }));
    hist.addEventListener("toggle", async () => {
      if (!hist.open || hist.dataset.loaded) return; hist.dataset.loaded = "1";
      try { for (const h of await api("visibility/history?prompt_id=" + p.id)) hist.append(el("p", {}, el("b", { text: new Date(h.ts).toISOString().slice(0, 10) + " " + h.engine + ": " }), h.error ? "error" : (h.cited ? "cited" : h.mentioned ? "named" : "not mentioned") + (h.sentiment ? " (" + h.sentiment.s + ")" : ""))); } catch {}
    });
    q.append(hist);
    const answers = Object.entries(p.results).filter(([, r]) => r && r.excerpt);
    if (answers.length) {
      const det = el("details", {}, el("summary", { text: "answers" }));
      for (const [eng, r] of answers) det.append(el("p", {}, el("b", { text: eng + ": " }), r.excerpt));
      q.append(det);
    }
    const win = el("button", { class: "icon-btn", type: "button", text: "How to win", title: "Concrete steps from what the AI answers say and cite" });
    win.dataset.k = "win";
    win.addEventListener("click", async () => {
      win.textContent = "…";
      const box = el("div", { class: "recs" });
      try {
        const r = await apiSend("visibility/recommend", "POST", { prompt_id: p.id });
        box.append(el("p", { text: r.summary }));
        const ol = el("ol"); for (const a of r.actions) ol.append(el("li", {}, el("b", { text: a.action }), " ", el("span", { class: "m", text: a.why }))); box.append(ol);
      } catch (e) { box.append(el("p", { class: "m", text: e.message })); }
      q.append(box); win.textContent = "How to win";
    });
    const brief = el("button", { class: "icon-btn", type: "button", text: "Brief", title: "Draft a page brief to win this question" });
    brief.addEventListener("click", async () => {
      brief.textContent = "…";
      const box = el("div", { class: "recs" });
      try {
        const r = await apiSend("visibility/brief", "POST", { prompt_id: p.id });
        const pre = el("pre", { class: "brief", text: r.markdown });
        const cp = el("button", { class: "icon-btn", type: "button", text: "Copy" }); cp.addEventListener("click", () => navigator.clipboard?.writeText(r.markdown));
        box.append(el("p", { class: "m", text: "AI draft: check every claim before publishing (fill in your fact sheet for more accurate briefs)." }), cp, pre);
      } catch (e) { box.append(el("p", { class: "m", text: e.message })); }
      q.append(box); brief.textContent = "Brief";
    });
    const run = el("button", { class: "icon-btn", type: "button", text: "Check now" });
    run.addEventListener("click", async () => { run.textContent = "…"; try { await apiSend("visibility/run", "POST", { prompt_id: p.id }); } catch (e) { msg.textContent = e.message; } loadVisibility(); });
    const del = el("button", { class: "icon-btn", type: "button", text: "Stop tracking", "aria-label": "Stop tracking" });
    del.addEventListener("click", async () => { try { await apiSend("visibility/prompts/" + p.id, "DELETE"); } catch (e) { msg.textContent = e.message; } loadVisibility(); });
    tb.append(el("tr", {}, q, ...v.engines.map((e) => el("td", {}, visCell(p.results[e.id]))), el("td", { class: "n" }, (() => { const m = el("details", { class: "menu" }, el("summary", { class: "icon-btn", text: "⋯", "aria-label": "Actions" }), el("div", {}, run, win, brief, del)); return m; })())));
  }
  // competitors
  const cl = $("#vis-comp-list"); cl.replaceChildren();
  for (const c of v.competitors) {
    const x = el("button", { type: "button", text: "×", "aria-label": "Remove " + c.name });
    x.addEventListener("click", async () => { try { await apiSend("visibility/competitors/" + c.id, "DELETE"); } catch (e) { msg.textContent = e.message; } loadVisibility(); });
    cl.append(el("span", { class: "chip", text: c.name + (c.domain ? " (" + c.domain + ")" : "") }, x));
  }
  // share of voice
  const sh = $("#vis-sov thead tr"); sh.replaceChildren(el("th", { text: "Brand" }), ...v.engines.map((e) => el("th", {}, e.label, el("small", { text: "named / cited" }))), el("th", { text: "Tone when named" }));
  const sb = $("#vis-sov tbody"); sb.replaceChildren();
  if (v.competitors.length) for (const row of v.shareOfVoice) sb.append(el("tr", {},
    el("td", {}, el("span", { class: row.you ? "chip you" : "chip", text: row.name })),
    ...v.engines.map((e) => el("td", { class: "n", text: row[e.id] ? pct(row[e.id].named) + " / " + pct(row[e.id].cited) : "–" })),
    toneCell(row.tone)));
  else sb.append(el("tr", {}, el("td", { class: "empty", colspan: String(v.engines.length + 2), text: "Add competitors above to compare how often AI names them vs you." })));
  // citation gaps
  const g = $("#vis-gaps"); g.replaceChildren();
  if (!v.citationGaps.length) g.append(el("li", { class: "m", text: "No gaps yet. Run your questions to see which sites AI cites instead of you." }));
  for (const [gi, x] of v.citationGaps.entries()) g.append(el("li", gi >= 5 ? { "data-more": "1", hidden: "" } : {},
    el("span", { class: "d", text: x.domain }),
    el("span", { class: "chip", text: x.kindLabel || (x.competitor ? "Competitor" : "Article") }),
    el("span", { class: "m", text: "cited for " + x.questions + " question" + (x.questions === 1 ? "" : "s") + " · " + x.engines.join(", ") }),
    /^https?:\/\//.test(x.example || "") ? el("a", { class: "m", href: x.example, target: "_blank", rel: "noopener noreferrer", text: x.example.replace(/^https?:\/\/(www\.)?/, "") }) : "",
    x.action ? el("div", { class: "m", style: "flex-basis:100%;color:var(--text-2)", text: "→ " + x.action }) : ""));
  if (v.citationGaps.length > 5) { const more = el("li", {}, (() => { const b = el("button", { class: "icon-btn", type: "button", text: "Show all " + v.citationGaps.length }); b.addEventListener("click", () => { g.querySelectorAll("[data-more]").forEach((x) => x.hidden = false); more.remove(); }); return b; })()); g.append(more); }
}
$("#vis-comp-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const n = $("#vis-comp").value.trim(); if (!n) return;
  try { await apiSend("visibility/competitors", "POST", { name: n }); $("#vis-comp").value = ""; } catch (err) { $("#vis-msg").textContent = err.message; }
  loadVisibility();
});
$("#vis-suggest").addEventListener("click", async () => {
  const b = $("#vis-suggest"), ul = $("#vis-sugg"); b.disabled = true; b.textContent = "Reading your site…"; ul.replaceChildren();
  try {
    const r = await apiSend("visibility/suggest", "POST", {});
    if (!r.questions.length) ul.append(el("li", { class: "m", text: "No new suggestions." }));
    for (const q of r.questions) {
      const t = el("button", { class: "icon-btn", type: "button", text: "Track" });
      const li = el("li", {}, el("span", { text: q }), t);
      t.addEventListener("click", async () => { try { await apiSend("visibility/prompts", "POST", { prompt: q }); li.remove(); } catch (err) { $("#vis-msg").textContent = err.message; } loadVisibility(); });
      ul.append(li);
    }
  } catch (err) { $("#vis-msg").textContent = err.message; }
  b.disabled = false; b.textContent = "Suggest questions from my site";
});
$("#vis-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const q = $("#vis-q").value.trim(); if (!q) return;
  try { await apiSend("visibility/prompts", "POST", { prompt: q, city: $("#vis-city").value.trim(), persona: $("#vis-persona").value.trim() }); $("#vis-q").value = ""; } catch (err) { $("#vis-msg").textContent = err.message; }
  loadVisibility();
});

function renderAiVisits(v, s) {
  $("#av-total").textContent = fmt(v.total); const kf = $("#k-fromai"); if (kf) kf.textContent = fmt(v.total);
  const ratio = $("#av-ratio");
  if (ratio) ratio.textContent = s && s.visits ? (v.total ? "AI bots read " + fmt(Math.round(s.visits / v.total)) + " pages for every visitor they sent." : "AI bots read " + fmt(s.visits) + " pages and sent no visitors yet.") : "";
  const src = $("#av-sources"); src.replaceChildren();
  if (!v.total) src.append(el("span", { text: "No visits from AI answers yet. When someone clicks a link to your site in ChatGPT, Perplexity, Gemini, Claude or Copilot, it shows up here." }));
  const top = Math.max(1, ...v.bySource.map((x) => x.visits));
  for (const s of v.bySource) src.append(el("div", { class: "srcrow" }, el("div", { class: "srchead" }, el("span", { text: s.source }), el("b", { text: fmt(s.visits) })), el("div", { class: "bar", style: "width:" + Math.max(3, (s.visits / top) * 100) + "%" })));
}
function renderLoop(rows) {
  const tb = $("#loop tbody"); tb.replaceChildren();
  if (!rows.length) { tb.append(el("tr", {}, el("td", { class: "empty", colspan: "4", text: "No data yet: bot reads, citations and AI visits will line up here page by page." }))); return; }
  for (const r of rows.slice(0, 15)) tb.append(el("tr", {},
    el("td", {}, el("span", { class: "path", title: r.path, text: r.path })),
    el("td", { class: "n", text: r.botReads ? fmt(r.botReads) : "–" }),
    el("td", { class: "n", title: r.citedBy.join(", "), text: r.cited ? fmt(r.cited) : "–" }),
    el("td", { class: "n", text: r.aiVisits ? fmt(r.aiVisits) : "–" })));
}
const FACT_FIELDS = [["name", "Business name"], ["description", "What you do (1–2 sentences)", "area"], ["services", "Services (one per line)", "list"], ["areaServed", "Area served"], ["address", "Address"], ["phone", "Phone"], ["email", "Email"], ["hours", "Hours"], ["priceRange", "Prices (e.g. from $1,500)"], ["founded", "Founded (year)"], ["links", "Profiles: LinkedIn, Google Business, Yelp… (one URL per line)", "list"], ["notes", "Anything else AI gets wrong about you", "area"]];
async function renderFacts() {
  const form = $("#facts-form"); form.replaceChildren();
  let f = null; try { f = (await api("facts")).facts; } catch {}
  const type = el("select", { name: "type", "aria-label": "Business type" });
  for (const t of ["Organization", "LocalBusiness", "ProfessionalService", "Store", "Restaurant", "MedicalBusiness", "LegalService", "SoftwareApplication", "Person"]) { const o = el("option", { value: t, text: t }); if (f && f.type === t) o.selected = true; type.append(o); }
  form.append(el("label", { class: "fl" }, el("span", { text: "Type" }), type));
  for (const [k, label, kind] of FACT_FIELDS) {
    const v = f ? (Array.isArray(f[k]) ? f[k].join("\n") : f[k] || "") : "";
    const input = kind ? el("textarea", { name: k, rows: kind === "list" ? "3" : "2" }) : el("input", { name: k });
    input.value = v;
    form.append(el("label", { class: "fl" }, el("span", { text: label }), input));
  }
  const save = el("button", { class: "btn", type: "submit", text: "Save facts" });
  form.append(el("div", {}, save));
}
$("#pf-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const out = $("#pf-out"); out.replaceChildren(el("li", { class: "m", text: "Looking up your Google Business Profile…" }));
  try {
    const r = await apiSend("profile-check", "POST", { query: $("#pf-q").value.trim() });
    out.replaceChildren();
    if (!r.found) { out.append(el("li", { class: "m", text: "No Google Business Profile found for “" + r.query + "” in " + r.market + ". Create or claim one: Google AI Mode and Maps answers rely on it." })); return; }
    out.append(el("li", { class: "m", text: "Found: " + r.title + " (" + r.market + ")" }));
    for (const c of r.checks) out.append(el("li", {},
      el("span", { class: "ic " + (c.ok === true ? "ok" : c.ok === false ? "bad" : "na"), text: c.ok === true ? "✓" : c.ok === false ? "!" : "·" }),
      el("span", { class: "d", text: c.label }),
      el("span", { class: "m", text: "Profile: " + (c.profile || "–") + (c.yours ? " · Yours: " + c.yours : "") })));
  } catch (err) { out.replaceChildren(el("li", { class: "m", text: err.message })); }
});
$("#facts-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target); const body = {};
  for (const [k, v] of fd.entries()) body[k] = String(v);
  for (const k of ["services", "links"]) body[k] = (body[k] || "").split("\n").map((x) => x.trim()).filter(Boolean);
  try { await apiSend("facts", "PUT", body); $("#facts-msg").textContent = "Saved. AI answers are now checked against these facts, and your homepage gets matching structured data."; }
  catch (err) { $("#facts-msg").textContent = err.message; }
});
async function renderLeads() {
  let d; try { d = await api("leads"); } catch { return; }
  $("#ld-endpoint").textContent = d.on ? "agents connect at " + d.endpoint : "agent endpoint is off";
  const ul = $("#ld-list"); ul.replaceChildren();
  if (!d.leads.length) ul.append(el("li", { class: "m", text: "None yet. AI agents (Claude, ChatGPT and others that support MCP) can send enquiries on a visitor's behalf; you'll get each one by email too." }));
  for (const l of d.leads) ul.append(el("li", {},
    el("span", { class: "d", text: l.name + " <" + l.email + ">" }),
    el("span", { class: "m", text: new Date(l.ts).toLocaleString() + (l.agent ? " · via " + l.agent : "") }),
    el("div", { style: "flex-basis:100%;color:var(--text-2);white-space:pre-wrap", text: l.message })));
}
function showTab(t) {
  if (!document.querySelector('.tabs [data-go="' + t + '"]')) t = "overview";
  document.querySelectorAll("[data-tab]").forEach((s) => { s.hidden = s.dataset.tab !== t; });
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.go === t)));
  try { history.replaceState(null, "", "#" + t); } catch {}
  if (t === "overview") setTimeout(load, 0);
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.go)));
async function renderNext() {
  const [v, f, s, st] = await Promise.all([api("visibility").catch(() => null), api("facts").catch(() => null), api("settings").catch(() => null), api("setup").catch(() => null)]);
  const items = [
    [!!(st && st.lastBot && st.lastBot.ts), "AI bots are reading your site", "Waiting for the first AI bot. If you just connected, this usually happens within a day.", "bots"],
    [!!(v && v.prompts.length), "Track the questions your customers ask AI", "Add or accept a few suggested questions.", "vis"],
    [!!(v && v.competitors.length), "Add 2–3 competitors", "See how often AI names them instead of you.", "vis"],
    [!!(f && f.facts), "Confirm your fact sheet", "AI answers get checked against it, and your pages get matching structured data.", "fix"],
    [!!(s && (s.emailReports || s.webhook)), "Get the weekly email or Slack alerts", "So you hear when AI starts or stops recommending you.", "fix"],
  ];
  const done = items.filter((x) => x[0]).length;
  $("#next-progress").textContent = done + " of " + items.length + " done"; $("#next-bar").style.width = Math.round((done / items.length) * 100) + "%";
  const ul = $("#next-list"); ul.replaceChildren();
  for (const [ok, title, hint, tab] of items) {
    const li = el("li", { class: ok ? "done" : "" }, el("span", { class: "ic " + (ok ? "ok" : "na"), text: ok ? "✓" : "·" }), el("span", { class: "d", text: title }), ok ? "" : el("span", { class: "m", text: hint }));
    if (!ok) { const b = el("button", { class: "icon-btn", type: "button", text: "Do it", style: "margin-left:auto" }); b.addEventListener("click", () => showTab(tab)); li.append(b); }
    ul.append(li);
  }
  if (done === items.length) $("#next").hidden = true;
}
async function renderReadiness() {
  const ul = $("#rd-checks"); ul.replaceChildren();
  let g; try { g = await api("readiness"); } catch (e) { $("#rd-score").textContent = "couldn't check"; const kr = $("#k-ready-sub"); if (kr) kr.textContent = "Couldn't check your homepage"; return; }
  $("#rd-score").textContent = g.score + "/100 · grade " + g.grade;
  { const kg = $("#k-grade"); if (kg && g.grade) { kg.textContent = g.grade; $("#k-score").textContent = g.score + " / 100"; const bad = g.checks.filter((c) => !c.ok).length; $("#k-ready-sub").textContent = bad ? bad + (bad === 1 ? " fix" : " fixes") + " in the Fix tab" : "Nothing to fix"; } }
  for (const c of g.checks) ul.append(el("li", {},
    el("span", { class: "ic " + (c.ok ? "ok" : "bad"), text: c.ok ? "✓" : "!" }),
    el("span", { class: "d", text: c.label }),
    el("span", { class: "m", text: c.ok ? c.detail : c.detail + " · " + c.fix })));
}
async function renderAccess() {
  let s; try { s = await api("settings"); } catch { return; }
  const blocked = new Set(s.blockedBots);
  $("#ac-note").textContent = (s.robotsSignals ? "robots.txt declares how AI may use your content (Content-Signal). " : "") +
    (s.canToggle ? "Click a bot to block or allow it. Search engines are never blocked." : "Set BLOCK_BOTS in wrangler.toml to block bots.") +
    " In-browser agents (WebMCP, Chrome experimental): " + (s.webmcp ? "on." : "off.");
  $("#pf-market") && ($("#pf-market").textContent = "market: " + s.market.country);
  const mk = el(s.canToggle ? "select" : "span", { class: "chip", "aria-label": "Market", title: "Country/language for Google AI Overviews, AI Mode, search volume and the Business Profile check" });
  if (s.canToggle) {
    for (const m of s.markets) { const o = el("option", { value: String(m.code), text: "Market: " + m.country }); if (m.code === s.market.code) o.selected = true; mk.append(o); }
    mk.addEventListener("change", async () => { try { await apiSend("settings", "POST", { market: Number(mk.value) }); } catch (e) { $("#ac-note").textContent = e.message; } renderAccess(); });
  } else mk.textContent = "Market: " + s.market.country + " (VIS_LOCATION_CODE)";
  $("#ac-note").append(el("div", { style: "margin-top:8px" }, mk));
  // alerts to Slack / Teams / Zapier
  const hook = el("form", { class: "preview-form", style: "margin-top:10px" });
  const hin = el("input", { placeholder: s.webhook ? "Webhook set: " + s.webhook : "Slack, Teams or Zapier webhook URL for alerts", "aria-label": "Webhook URL" });
  hook.append(el("label", { class: "field" }, hin));
  if (s.canToggle) {
    hook.append(el("button", { class: "btn", type: "submit", text: "Save" }));
    hook.addEventListener("submit", async (e) => { e.preventDefault(); try { await apiSend("settings", "POST", { webhook: hin.value.trim() }); await apiSend("settings/test-webhook", "POST", {}); $("#ac-note").append(el("div", { text: "Webhook saved; a test message was sent." })); } catch (err) { $("#ac-note").append(el("div", { text: err.message })); } });
  } else { hin.disabled = true; if (!s.webhook) hin.placeholder = "Set ALERT_WEBHOOK in wrangler.toml for Slack/Teams/Zapier alerts"; }
  $("#ac-note").append(hook);
  if (s.canToggle) {
    const w = el("button", { class: "icon-btn", type: "button", text: s.webmcp ? "Turn WebMCP off" : "Turn WebMCP on", style: "margin-left:8px" });
    w.addEventListener("click", async () => { try { await apiSend("settings", "POST", { webmcp: !s.webmcp }); } catch {} renderAccess(); });
    $("#ac-note").append(w);
  }
  const box = $("#ac-bots"); box.replaceChildren();
  for (const b of s.bots) {
    const on = !blocked.has(b.name);
    const chip = el(s.canToggle ? "button" : "span", { class: "chip" + (on ? "" : " off"), type: "button", title: b.vendor + " · " + b.category, text: (on ? "✓ " : "⨯ ") + b.name });
    if (s.canToggle) chip.addEventListener("click", async () => {
      const next = new Set(blocked); on ? next.add(b.name) : next.delete(b.name);
      try { await apiSend("settings", "POST", { blockedBots: [...next] }); } catch (e) { $("#ac-note").textContent = e.message; }
      renderAccess();
    });
    box.append(chip);
  }
}
$("#rd-go").addEventListener("click", async () => {
  const ul = $("#rd-list"); ul.replaceChildren(el("li", { class: "m", text: "Searching Reddit…" }));
  try {
    const r = await apiSend("reddit", "POST", {});
    ul.replaceChildren();
    if (!r.threads.length) ul.append(el("li", { class: "m", text: "No threads found." }));
    for (const t of r.threads) ul.append(el("li", {},
      el("a", { class: "d", href: t.url, target: "_blank", rel: "noopener noreferrer", text: t.title }),
      t.you ? el("span", { class: "chip you", text: "mentions you" }) : "",
      ...t.competitors.map((c) => el("span", { class: "chip", text: c })),
      el("div", { class: "m", style: "flex-basis:100%", text: t.snippet + " · topic: " + t.query })));
  } catch (err) { ul.replaceChildren(el("li", { class: "m", text: err.message })); }
});
$("#pr-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const go = $("#pr-go"); go.disabled = true; go.textContent = "Working…"; $("#pr-msg").textContent = "Checking the site and asking AI… about a minute.";
  try {
    const r = await fetch("/_twinpage/api/prospect", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: $("#pr-url").value.trim() }) });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || "HTTP " + r.status); }
    const blob = await r.blob(); const a = el("a", { href: URL.createObjectURL(blob), download: "ai-search-audit-" + $("#pr-url").value.trim().replace(/[^a-z0-9.-]+/gi, "") + (blob.type.includes("pdf") ? ".pdf" : ".html") });
    document.body.append(a); a.click(); a.remove(); $("#pr-msg").textContent = "Downloaded.";
  } catch (err) { $("#pr-msg").textContent = err.message; }
  go.disabled = false; go.textContent = "Create PDF";
});
$("#share").addEventListener("click", async () => {
  try { const r = await apiSend("share", "POST", { days: 30 }); await navigator.clipboard?.writeText(r.url).catch(() => {}); prompt("Read-only report link (valid 30 days, copied):", r.url); }
  catch (e) { alert(e.message); }
});
async function load() {
  $("#pdf").href = "/_twinpage/api/report?range=" + range;
  document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === range)));
  const [s, d, b, p, av, lp] = await Promise.all([api("summary?range=" + range), api("daily?range=" + range), api("bots?range=" + range), api("pages?range=" + range), api("ai-visits?range=" + range).catch(() => null), api("loop?range=" + range).catch(() => null)]);
  renderSummary(s); renderChart(d, s.visits === 0); renderBots(b); renderPages(p);
  if (av) renderAiVisits(av, s);
  if (lp) renderLoop(lp);
}
document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => { range = b.dataset.r; try { localStorage.setItem("tp-range", range); } catch {} load(); }));
$("#pv-form").addEventListener("submit", (e) => { e.preventDefault(); preview(); });
$("#pv-copy").addEventListener("click", () => navigator.clipboard?.writeText($("#pv-md").textContent));
let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(load, 150); });
$("#go-view").addEventListener("click", () => { showTab("bots"); setTimeout(() => { $("#view").scrollIntoView({ behavior: "smooth" }); $("#pv-path").focus(); }, 0); });
showTab((location.hash || "#overview").slice(1)); renderNext(); load(); renderSetup(); loadVisibility(); renderTrend(); renderReadiness(); renderAccess(); renderFacts(); renderLeads(); setInterval(load, 60000);
`;

export function page(title: string, nonce: string, body: string, script = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(FAVICON)}">
<style nonce="${nonce}">${CSS}</style></head><body>${body}${script ? `<script nonce="${nonce}">${script}</script>` : ""}</body></html>`;
}

export function dashboardHtml(host: string, nonce: string, version: string, whiteLabel = false, appNav = false): string {
  const kpi = (id: string, label: string, sub: string, k: keyof typeof ICONS, tone = "") =>
    `<div class="card kpi"><div class="label">${hi(k, tone)}${label}</div><div class="num" id="${id}">–</div><div class="sub">${sub}</div></div>`;
  const brand = whiteLabel
    ? `<div class="brand"><span>${esc(host)}</span></div>`
    : `<a class="brand" href="${appNav ? "https://app.twinpage.dev/" : "/_twinpage"}">${BRAND}</a>`;
  const footer = whiteLabel
    ? `<footer><span>${esc(host)} · AI visibility</span><span>No IP addresses stored · search engines always get your normal site</span></footer>`
    : `<footer><span>Twinpage v${esc(version)} · open-source core</span><span>No IP addresses stored · search engines always get your normal site</span></footer>`;
  const tab = (go: string, label: string, k: keyof typeof ICONS) => `<button data-go="${go}" role="tab">${icon(k)}<span>${label}</span></button>`;
  const title = (t: string, h: string, p: string) => `<div class="title" data-tab="${t}"><h1>${h}</h1><p>${p}</p></div>`;
  return page(whiteLabel ? `AI visibility · ${host}` : `Twinpage · ${host}`, nonce, `
<div class="app">
<aside class="side">
  ${brand}
  <div class="site-pill"><span class="fav">${icon("globe")}</span><span style="min-width:0"><b>${esc(host)}</b><small><span class="dot on"></span>Live</small></span></div>
  <nav class="tabs" role="tablist" aria-label="Dashboard sections">
    ${tab("overview", "Overview", "overview")}${tab("vis", "AI visibility", "chat")}${tab("bots", "Bots &amp; pages", "bot")}${tab("fix", "Fix", "wrench")}${tab("grow", "Grow", "grow")}${tab("settings", "Settings", "sliders")}
  </nav>
  ${appNav ? `<div class="more"><a class="lnk" href="https://app.twinpage.dev/">${icon("sites")}All sites</a><a class="lnk" href="https://app.twinpage.dev/billing">${icon("card")}Billing</a><a class="lnk" href="mailto:hello@twinpage.dev">${icon("help")}Help</a></div>` : ""}
</aside>
<div class="shell"><div class="panel">
<div class="topbar">
  <div class="live" id="live"><span class="dot"></span><span>loading…</span></div>
  <div class="right">
    <div class="seg" role="group" aria-label="Date range"><button data-r="7d">7d</button><button data-r="30d">30d</button><button data-r="90d">90d</button></div>
    <a class="icon-btn" id="pdf" href="/_twinpage/api/report?range=30d" title="Client-ready PDF report for this date range">${icon("download", 16)}PDF report</a>
    <button class="icon-btn" id="share" type="button" title="Read-only report link for a client, valid 30 days">${icon("link", 16)}Share link</button>
    <button class="icon-btn dark" id="go-view" type="button">${icon("eye", 16)}View as AI</button>
  </div>
</div>
<div class="wrap">
${title("overview", "Overview", "Which AI bots read your site, and whether AI names you.")}
${title("vis", "AI visibility", "Do AI assistants name and cite you? Your questions are re-checked every week.")}
${title("bots", "Bots &amp; pages", "Which AI bots came, what they read, and what they got.")}
${title("fix", "Fix", "Make your site easy for AI to read, quote and get right.")}
${title("grow", "Grow", "Places to show up, content to write, and people who found you through AI.")}
${title("settings", "Settings", esc(host))}

<section data-tab="overview" class="card" id="next">
  <div class="head"><h2>${hi("check")}What to do next</h2><span class="progress"><span id="next-progress"></span><i><b id="next-bar" style="width:0"></b></i></span></div>
  <ul class="gaps" id="next-list"></ul>
</section>

<section data-tab="overview" class="kpis">
  <div class="card kpi"><div class="label">${hi("bot")}AI bot visits</div><div class="num"><span id="k-visits">–</span><span class="delta" id="k-delta"></span></div><div class="sub" id="k-prev">&nbsp;</div></div>
  <div class="card kpi"><div class="label">${hi("chat", "ink")}AI mentions</div><div class="num"><span id="k-mention">–</span></div><div class="sub" id="k-mention-sub">Add questions to start checking</div></div>
  <div class="card kpi"><div class="label">${hi("cursor")}Visits from AI</div><div class="num"><span id="k-fromai">–</span></div><div class="sub">People who clicked through from an AI answer</div></div>
  <div class="card kpi"><div class="label">${hi("shield", "pink")}AI readiness</div><div class="num"><span id="k-grade">–</span><span class="delta" id="k-score"></span></div><div class="sub" id="k-ready-sub">Checking your homepage…</div></div>
</section>

<section data-tab="overview" class="card">
  <div class="head"><h2>${hi("bars")}AI visits per day</h2>
    <div class="legend"><span><i class="sw" style="background:var(--s-on-demand)"></i>Answering now</span><span><i class="sw" style="background:var(--s-search)"></i>Search index</span><span><i class="sw" style="background:var(--s-training)"></i>Training</span><span><i class="sw" style="background:var(--s-other)"></i>Tools (.md)</span></div>
  </div>
  <div style="position:relative"><div class="chart" id="chart"></div><div class="tip" id="tip"></div></div>
</section>

<section data-tab="bots" class="kpis">
  ${kpi("k-twins", "AI-ready pages sent", "Clean copies served to AI bots", "page")}
  ${kpi("k-tokens", "Text sent to AI", "Tokens, about 4 characters each", "facts", "ink")}
  ${kpi("k-bots", "Distinct bots", "AI agents and crawlers", "bot")}
  ${kpi("k-search", "Search engine visits", "Google &amp; co. get your normal site", "globe", "blue")}
</section>

<section data-tab="bots" class="grid2">
  <div class="card"><div class="head"><h2>${hi("bot", "ink")}Which AI bots came</h2></div>
    <div style="overflow-x:auto"><table id="bots"><thead><tr><th>Bot</th><th>Type</th><th class="n">Visits</th><th class="n">Last</th></tr></thead><tbody></tbody></table></div></div>
  <div class="card"><div class="head"><h2>${hi("page")}Pages AI read most</h2><span class="vendor" id="k-pages-wrap"><span id="k-pages">–</span> pages</span></div>
    <div style="overflow-x:auto"><table id="pages"><thead><tr><th>Page</th><th class="n">Bots</th><th class="n">Visits</th></tr></thead><tbody></tbody></table></div></div>
</section>

<section data-tab="overview" class="grid2">
  <div class="card"><div class="head"><h2>${hi("cursor")}Visits from AI answers</h2><span class="vendor"><span id="av-total">–</span> people</span></div>
    <p class="note">People who clicked a link to you in an AI answer. Daily totals only, no IPs.</p>
    <div class="chips" id="av-sources"></div>
    <p class="note" id="av-ratio" style="margin-top:12px"></p></div>
  <div class="card"><div class="head"><h2>${hi("loop")}The loop, page by page</h2><span class="vendor">read → cited → visited</span></div>
    <div style="overflow-x:auto"><table id="loop"><thead><tr><th>Page</th><th class="n">AI reads</th><th class="n">Cited</th><th class="n">AI visits</th></tr></thead><tbody></tbody></table></div></div>
</section>

<section data-tab="fix" class="grid2">
  <div class="card" id="ready"><div class="head"><h2>${hi("shield", "pink")}AI readiness</h2><span class="vendor" id="rd-score">checking…</span></div>
    <ul class="gaps" id="rd-checks"></ul></div>
  <div class="card" id="access"><div class="head"><h2>${hi("lock", "ink")}AI bot access</h2><span class="vendor">robots.txt + enforced at the edge</span></div>
    <p class="note" id="ac-note"></p>
    <div class="chips" id="ac-bots"></div></div>
</section>

<section data-tab="grow" class="card" id="reddit">
  <div class="head"><h2>${hi("thread", "pink")}Reddit threads AI may cite</h2><button class="icon-btn" id="rd-go" type="button">Find threads</button></div>
  <p class="note">Reddit is one of the sites AI answers cite most. Answer the threads that fit, honestly and as yourself.</p>
  <ul class="gaps" id="rd-list"></ul>
</section>

<section data-tab="grow" class="card" id="prospect">
  <div class="head"><h2>${hi("trophy", "dark")}Prospect report</h2><span class="vendor">Audit any site for a pitch · PDF · up to 10 a day</span></div>
  <form class="preview-form" id="pr-form"><label class="field">${icon("globe", 16)}<input id="pr-url" placeholder="prospect.com" aria-label="Prospect website" required></label><button class="btn" type="submit" id="pr-go">${icon("download", 16)}Create PDF</button></form>
  <p class="note" id="pr-msg" role="status" style="margin-top:12px">Checks AI readiness and asks ChatGPT and Google's AI three questions suggested from the prospect's own site. Takes about a minute.</p>
</section>

<section data-tab="grow" class="card" id="leads">
  <div class="head"><h2>${hi("mail", "good")}Enquiries from AI agents</h2><span class="vendor" id="ld-endpoint"></span></div>
  <ul class="gaps" id="ld-list"></ul>
</section>

<section data-tab="fix" class="card" id="facts">
  <div class="head"><h2>${hi("facts")}What AI should know about you</h2><span class="vendor">AI answers are checked against this, and your pages get matching structured data.</span></div>
  <form id="facts-form" class="facts-grid"></form>
  <p class="note" id="facts-msg" role="status"></p>
  <div class="head" style="margin-top:26px"><h2>${hi("pin", "blue")}Google Business Profile check</h2><span class="vendor" id="pf-market"></span></div>
  <form class="preview-form" id="pf-form"><label class="field"><input id="pf-q" placeholder="Business name + city (default: from your fact sheet)" aria-label="Business to look up"></label><button class="btn dark" type="submit">Check profile</button></form>
  <ul class="gaps" id="pf-out"></ul>
</section>

<section data-tab="bots" class="card" id="view">
  <div class="head"><h2>${hi("eye", "dark")}View as AI</h2><span class="vendor">People and Google get your page. AI bots get the clean copy.</span></div>
  <form class="preview-form" id="pv-form">
    <label class="field"><span class="pre">${esc(host)}</span><input id="pv-path" value="/" spellcheck="false" autocomplete="off" aria-label="Path"></label>
    <button class="btn" type="submit">${icon("eye", 16)}View as AI</button>
  </form>
  <div id="pv-out" hidden>
    <div class="split">
      <div class="pane"><div class="bar2"><span><b>What people see</b> · <span id="pv-html-stats"></span></span><a class="btn ghost" id="pv-open" target="_blank" rel="noopener">Open ↗</a></div>
        <iframe id="pv-frame" title="Human page" loading="lazy" referrerpolicy="same-origin"></iframe></div>
      <div class="pane"><div class="bar2"><span><b>What AI reads</b> · <span id="pv-md-stats"></span> <span class="savings" id="pv-save"></span></span><button class="btn ghost" id="pv-copy" type="button">Copy</button></div>
        <pre id="pv-md"></pre></div>
    </div>
  </div>
</section>

<section data-tab="vis" class="card" id="vis">
  <div class="head"><h2>${hi("chat", "ink")}Questions you track</h2><span class="vendor">Re-checked weekly with each AI assistant</span></div>
  <div class="vis-rates" id="vis-rates"></div>
  <div class="trend" id="vis-trend"></div>
  <form class="preview-form" id="vis-form" style="margin-bottom:12px">
    <label class="field"><input id="vis-q" placeholder="A question your customers ask AI, e.g. best Framer agency for startups" maxlength="300" aria-label="Question to track"></label>
    <button class="btn dark" type="submit">Add question</button>
    <button class="btn ghost" type="button" id="vis-suggest">Suggest from my site</button>
  </form>
  <div class="preview-form" style="margin:0 0 14px"><label class="field"><input id="vis-city" placeholder="Optional city, e.g. Austin, TX" maxlength="80" aria-label="City"></label><label class="field"><input id="vis-persona" placeholder="Optional persona, e.g. a startup founder" maxlength="80" aria-label="Persona"></label></div>
  <ul class="gaps sugg" id="vis-sugg"></ul>
  <p class="note" id="vis-msg" role="status"></p>
  <div style="overflow-x:auto"><table id="vis-table"><thead><tr><th>Question</th></tr></thead><tbody></tbody></table></div>
  <h3 class="vis-sub" id="competitors">Competitors &amp; share of voice</h3>
  <form class="preview-form" id="vis-comp-form" style="margin-bottom:10px">
    <label class="field"><input id="vis-comp" placeholder="Competitor name or website, e.g. acmestudio.com" maxlength="80" aria-label="Competitor"></label>
    <button class="btn ghost" type="submit">Add</button>
  </form>
  <div class="chips" id="vis-comp-list" style="margin-top:0;margin-bottom:10px"></div>
  <div style="overflow-x:auto"><table id="vis-sov"><thead><tr><th>Brand</th></tr></thead><tbody></tbody></table></div>
  <h3 class="vis-sub">Citation gaps: sites AI reads for these questions where you're not listed</h3>
  <ul class="gaps" id="vis-gaps"></ul>
</section>

<section data-tab="settings" class="card">
  <div class="head"><h2>${hi("link", "good")}Connection &amp; setup</h2></div>
  <ul class="checks" id="checks"><li><span class="ic na">–</span><div><div class="k">Checking…</div></div></li></ul>
</section>

${footer}
</div>
</div></div>
</div>`, SCRIPT);
}

export function loginHtml(host: string, nonce: string, state: "anonymous" | "bad-token" | "disabled", whiteLabel = false, hosted = false): string {
  if (hosted && state !== "bad-token" && !whiteLabel) {
    return page("Twinpage", nonce, `
<div class="wrap" style="max-width:440px;padding-top:12vh">
  <div class="brand" style="margin-bottom:22px">${BRAND}<span class="host">/ ${esc(host)}</span></div>
  <div class="card">
    <p style="margin:0 0 16px;color:var(--text-2)">Your dashboard lives in your Twinpage account.</p>
    <a class="btn" href="https://app.twinpage.dev/">Sign in to Twinpage</a>
    <details style="margin-top:16px"><summary class="note" style="cursor:pointer">Have an access link or token?</summary>
      <form method="get" action="/_twinpage" class="preview-form" style="margin-top:10px"><label class="field"><input name="token" type="password" placeholder="Token" aria-label="Dashboard token" required></label><button class="btn" type="submit">Open</button></form></details>
  </div>
</div>`);
  }
  const msg =
    state === "disabled"
      ? `The dashboard is off. Set a token with <span class="code">wrangler secret put DASHBOARD_TOKEN</span>, then open <span class="code">/_twinpage?token=…</span>`
      : state === "bad-token"
        ? "That token is not right. Try again."
        : "Enter your dashboard token (the DASHBOARD_TOKEN you set when you deployed Twinpage), or open the link with ?token= you saved.";
  return page(whiteLabel ? `AI visibility · ${host}` : "Twinpage", nonce, `
<div class="wrap" style="max-width:440px;padding-top:12vh">
  <div class="brand" style="margin-bottom:22px">${whiteLabel ? `<span>${esc(host)}</span>` : `${BRAND}<span class="host">/ ${esc(host)}</span>`}</div>
  <div class="card">
    <p style="margin:0 0 16px;color:var(--text-2)">${msg}</p>
    ${state === "disabled" ? "" : `<form method="get" action="/_twinpage" class="preview-form"><label class="field"><input name="token" type="password" placeholder="Token" autocomplete="current-password" aria-label="Dashboard token" required></label><button class="btn" type="submit">Open</button></form>`}
  </div>
</div>`);
}
