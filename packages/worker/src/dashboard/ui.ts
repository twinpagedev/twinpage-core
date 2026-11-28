// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The dashboard: one self-contained HTML page, no framework, no external
 * requests (§6.5). All data comes from /_twinpage/api/* and is rendered with
 * textContent only, because bot names and paths are attacker-controlled.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const LOGO = `<svg class="logo" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="2.5" width="12" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="9.5" y="6.5" width="12" height="15" rx="2.5" fill="var(--accent)" stroke="var(--accent)" stroke-width="1.6"/><path d="M12.5 11h6M12.5 14h6M12.5 17h3.5" stroke="var(--bg)" stroke-width="1.6" stroke-linecap="round"/></svg>`;

const CSS = `
:root{color-scheme:dark;
--bg:#0a0b0d;--surface:#101216;--surface-2:#15181d;--line:#1f232a;--line-2:#2a2f38;
--text:#eceef1;--text-2:#9aa1ad;--text-3:#646b78;
--accent:#c8f169;--accent-ink:#0a0b0d;
--s-on-demand:#338ced;--s-search:#e76624;--s-training:#00a888;--s-other:#d28e05;
--good:#0aac23;--bad:#dc3c3d;
--mono:ui-monospace,"SF Mono","JetBrains Mono","Cascadia Code",Menlo,Consolas,monospace;
--sans:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 var(--sans);-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:1200px;margin:0 auto;padding:28px 24px 64px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;font-weight:600;letter-spacing:-.01em;font-size:16px}
.logo{width:24px;height:24px;color:var(--text)}
.brand .host{color:var(--text-3);font-family:var(--mono);font-weight:400;font-size:13px}
.right{display:flex;align-items:center;gap:14px}
.live{display:flex;align-items:center;gap:8px;color:var(--text-2);font-size:12px;font-family:var(--mono)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--text-3)}
.dot.on{background:var(--accent);box-shadow:0 0 0 4px rgb(200 241 105 / .12)}
.seg{display:inline-flex;background:var(--surface);border:1px solid var(--line);border-radius:9px;padding:3px}
.seg button{all:unset;cursor:pointer;font:500 12px var(--mono);color:var(--text-2);padding:5px 11px;border-radius:6px}
.seg button[aria-pressed=true]{background:var(--surface-2);color:var(--text);box-shadow:inset 0 0 0 1px var(--line-2)}
.seg button:focus-visible,.btn:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:20px}
.card h2{margin:0;font-size:13px;font-weight:500;color:var(--text-2);letter-spacing:.01em}
.card .head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.kpis{display:grid;grid-template-columns:1.6fr repeat(4,1fr);gap:12px;margin-bottom:12px}
.kpi .label{font-size:12px;color:var(--text-2)}
.kpi .num{font:500 28px/1.15 var(--mono);letter-spacing:-.03em;margin-top:8px;font-variant-numeric:tabular-nums}
.kpi.hero .num{font-size:56px;letter-spacing:-.045em;margin-top:10px}
.kpi .sub{font:12px var(--mono);color:var(--text-3);margin-top:6px}
.delta{display:inline-block;font:500 12px var(--mono);padding:2px 7px;border-radius:999px;background:var(--surface-2);color:var(--text-2);margin-left:8px;vertical-align:middle}
.delta.up{color:var(--accent);background:rgb(200 241 105 / .1)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--text-2)}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{width:9px;height:9px;border-radius:2px;display:inline-block}
.chart{position:relative;height:240px}
.chart svg{width:100%;height:100%;display:block;overflow:visible}
.chart .axis{fill:var(--text-3);font:11px var(--mono)}
.chart .grid{stroke:var(--line);stroke-width:1}
.chart .col:hover .hit{fill:rgb(255 255 255 / .03)}
.tip{position:absolute;pointer-events:none;background:var(--surface-2);border:1px solid var(--line-2);border-radius:10px;padding:10px 12px;font:12px var(--mono);min-width:150px;opacity:0;transition:opacity .08s;box-shadow:0 8px 30px rgb(0 0 0 / .4);z-index:2}
.tip .row{display:flex;justify-content:space-between;gap:16px;color:var(--text-2)}.tip .row b{color:var(--text);font-weight:500}
.tip .t{color:var(--text);margin-bottom:6px}
table{width:100%;border-collapse:collapse}
th{font-weight:500;font-size:11px;color:var(--text-3);text-align:left;padding:0 0 8px;text-transform:uppercase;letter-spacing:.06em}
td{padding:9px 0;border-top:1px solid var(--line);vertical-align:middle}
td.n,th.n{text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums}
td.muted{color:var(--text-3);font-family:var(--mono);font-size:12px}
.botname{display:flex;align-items:center;gap:9px;font-weight:500}
.vendor{color:var(--text-3);font-size:12px;font-weight:400}
.badge{font:11px var(--mono);padding:2px 7px;border-radius:999px;border:1px solid var(--line-2);color:var(--text-2);white-space:nowrap}
.path{text-decoration:none;font-family:var(--mono);font-size:12.5px;display:block;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.path:hover{color:var(--accent)}
.bar{height:3px;border-radius:2px;background:var(--accent);margin-top:6px;opacity:.85}
.empty{color:var(--text-3);font-size:13px;padding:22px 0;text-align:center}
.empty code,.code{font-family:var(--mono);background:var(--surface-2);border:1px solid var(--line);border-radius:6px;padding:2px 6px;color:var(--text)}
.preview-form{display:flex;gap:8px}
.field{flex:1;display:flex;align-items:center;background:var(--bg);border:1px solid var(--line-2);border-radius:10px;padding:0 12px;font-family:var(--mono);font-size:13px;min-width:0}
.field .pre{color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
.field input{all:unset;flex:1;padding:10px 0;color:var(--text);min-width:0}
.btn{all:unset;cursor:pointer;background:var(--accent);color:var(--accent-ink);font:600 13px var(--sans);padding:10px 16px;border-radius:10px;white-space:nowrap}
.btn.ghost{background:transparent;color:var(--text-2);border:1px solid var(--line-2);font-weight:500;padding:6px 10px;font-size:12px}
.split{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px}
.pane{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--bg);display:flex;flex-direction:column;min-width:0}
.pane .bar2{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-bottom:1px solid var(--line);font:12px var(--mono);color:var(--text-2);gap:8px}
.pane .bar2 b{color:var(--text);font-weight:500}
.pane iframe{border:0;width:100%;height:460px;background:#fff}
.pane pre{margin:0;padding:14px 16px;height:460px;overflow:auto;font:12.5px/1.6 var(--mono);color:var(--text);white-space:pre-wrap;word-break:break-word}
.savings{font:500 12px var(--mono);color:var(--accent)}
.checks{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:0 24px}
.checks li{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)}
.ic{width:18px;height:18px;border-radius:50%;display:inline-grid;place-items:center;font:700 11px var(--mono);flex:none;margin-top:1px}
.ic.ok{background:rgb(10 172 35 / .15);color:#3fd65a}.ic.bad{background:rgb(220 60 61 / .15);color:#ff6b6c}.ic.na{background:var(--surface-2);color:var(--text-3)}
.checks .k{font-weight:500}.checks .v{color:var(--text-3);font:12px var(--mono);word-break:break-all}
.vis-rates{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:16px}
.vis-rate{border:1px solid var(--line);border-radius:12px;padding:14px 16px;background:var(--bg)}
.vis-rate .num{font:500 26px/1.1 var(--mono);letter-spacing:-.03em;margin-top:6px}
.vis-rate .sub{font:12px var(--mono);color:var(--text-3);margin-top:4px}
.vcell{font:12px var(--mono);white-space:nowrap}
.vcell.yes{color:var(--accent)}.vcell.tone-positive{color:#3fd65a;white-space:normal}.vcell.tone-neutral{color:var(--text-2);white-space:normal}.vcell.tone-negative{color:#ff8a8a;white-space:normal}.vcell.no{color:var(--text-3)}.vcell.err{color:#ff8a8a}
.vq{max-width:420px}
#vis-table td,#vis-table th,#vis-sov td,#vis-sov th{padding-right:14px;vertical-align:top}
#vis-sov th small{display:block;font-weight:400;text-transform:none;letter-spacing:0;color:var(--text-3)}
.vq details summary{cursor:pointer;color:var(--text-3);font-size:12px;margin-top:4px}
.vq details p{font-size:12.5px;color:var(--text-2);margin:6px 0 0;line-height:1.5}
.icon-btn{all:unset;cursor:pointer;color:var(--text-3);font:12px var(--mono);padding:3px 8px;border:1px solid var(--line-2);border-radius:7px}
.icon-btn:hover{color:var(--text)}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;align-items:center;font-size:12px;color:var(--text-3)}
.chip{font:12px var(--mono);border:1px solid var(--line-2);border-radius:999px;padding:3px 9px;color:var(--text-2)}
.note{color:var(--text-3);font-size:13px;margin:0}
.vis-sub{font-size:13px;font-weight:500;margin:22px 0 8px;color:var(--text-2)}
.chip.you{border-color:var(--accent);color:var(--accent)}
button.chip{cursor:pointer;background:none}
.trend{margin:-4px 0 16px}.trend svg{width:100%;height:auto;max-height:140px;display:block}
.brief{white-space:pre-wrap;font:12px/1.5 var(--mono);max-height:420px;overflow:auto;margin:8px 0 0}
.tabs{display:flex;gap:4px;flex-wrap:wrap;margin:0 0 16px;border-bottom:1px solid var(--line)}
.tabs button{all:unset;cursor:pointer;padding:10px 14px;font-size:14px;color:var(--text-3);border-bottom:2px solid transparent;margin-bottom:-1px}
.tabs button[aria-selected="true"]{color:var(--text);border-bottom-color:var(--accent)}
.tabs button:focus-visible{outline:2px solid var(--accent)}
[data-tab][hidden]{display:none!important}
details.menu{position:relative;display:inline-block}details.menu>summary{list-style:none;cursor:pointer}details.menu>summary::-webkit-details-marker{display:none}
details.menu[open]>div{position:absolute;right:0;z-index:5;background:var(--surface);border:1px solid var(--line-2);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:140px}
.recs{margin-top:8px;padding:10px 12px;border:1px solid var(--line-2);border-radius:10px;font-size:12.5px;color:var(--text-2)}.recs ol{margin:6px 0 0;padding-left:18px}.recs li{margin:4px 0}
.facts-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;margin-top:14px}
.fl{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--text-3)}
.fl input,.fl textarea,.fl select{font:13px var(--sans,system-ui);color:var(--text);background:var(--bg);border:1px solid var(--line-2);border-radius:8px;padding:8px 10px}
@media (max-width:920px){.facts-grid{grid-template-columns:1fr}}.chip.off{color:#ff8a8a;border-color:rgb(220 60 61 / .4);text-decoration:line-through}
.chip button{all:unset;cursor:pointer;margin-left:6px;color:var(--text-3)}
.gaps{list-style:none;margin:0;padding:0}
.gaps li{padding:9px 0;border-top:1px solid var(--line);font-size:13px;display:flex;gap:10px;flex-wrap:wrap;align-items:baseline}
.gaps .d{font:13px var(--mono)}.gaps .m{color:var(--text-3);font:12px var(--mono)}
.sugg li{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:13px}
@media (max-width:920px){.vis-rates{grid-template-columns:1fr 1fr}}
footer{margin-top:28px;color:var(--text-3);font:12px var(--mono);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media (max-width:920px){.kpis{grid-template-columns:1fr 1fr}.kpi.hero{grid-column:1/-1}.grid2,.split,.checks{grid-template-columns:1fr}.wrap{padding:20px 16px 48px}}
`;

const SCRIPT = String.raw`
const $ = (s, el = document) => el.querySelector(s);
const CATS = [["on-demand","On-demand"],["search","Search index"],["training","Training"],["other","Tools (.md)"]];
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
  live.querySelector(".dot").className = "dot" + (fresh ? " on" : "");
  live.querySelector("span:last-child").textContent = s.lastSeen ? "last AI visit " + ago(s.lastSeen.ts) + " · " + (s.lastSeen.bot || "direct .md") : "no AI visits yet";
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
  const main = r.cited ? el("span", { class: "vcell yes", text: "★ cited #" + r.position + (r.mentioned ? " · named" : "") })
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
  $("#av-total").textContent = fmt(v.total);
  const ratio = $("#av-ratio");
  if (ratio) ratio.textContent = s && s.visits ? (v.total ? "AI bots read " + fmt(Math.round(s.visits / v.total)) + " pages for every visitor they sent." : "AI bots read " + fmt(s.visits) + " pages and sent no visitors yet.") : "";
  const src = $("#av-sources"); src.replaceChildren();
  if (!v.total) src.append(el("span", { text: "No visits from AI answers yet. When someone clicks a link to your site in ChatGPT, Perplexity, Gemini, Claude or Copilot, it shows up here." }));
  for (const s of v.bySource) src.append(el("span", { class: "chip", text: s.source + " · " + fmt(s.visits) }));
}
function renderLoop(rows) {
  const tb = $("#loop tbody"); tb.replaceChildren();
  if (!rows.length) { tb.append(el("tr", {}, el("td", { class: "empty", colspan: "4", text: "No data yet: bot reads, citations and AI visits will line up here page by page." }))); return; }
  for (const r of rows.slice(0, 15)) tb.append(el("tr", {},
    el("td", {}, el("span", { class: "path", title: r.path, text: r.path })),
    el("td", { class: "n", text: r.botReads ? fmt(r.botReads) : "–" }),
    el("td", { class: "n", title: r.citedBy.join(", "), text: r.cited ? r.cited + " (" + r.citedBy.join(", ") + ")" : "–" }),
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
  $("#next-progress").textContent = done + " of " + items.length + " done";
  const ul = $("#next-list"); ul.replaceChildren();
  for (const [ok, title, hint, tab] of items) {
    const li = el("li", {}, el("span", { class: "ic " + (ok ? "ok" : "na"), text: ok ? "✓" : "·" }), el("span", { class: "d", text: title }), ok ? "" : el("span", { class: "m", text: hint }));
    if (!ok) { const b = el("button", { class: "icon-btn", type: "button", text: "Do it", style: "margin-left:auto" }); b.addEventListener("click", () => showTab(tab)); li.append(b); }
    ul.append(li);
  }
  if (done === items.length) $("#next").hidden = true;
}
async function renderReadiness() {
  const ul = $("#rd-checks"); ul.replaceChildren();
  let g; try { g = await api("readiness"); } catch (e) { $("#rd-score").textContent = "couldn't check"; return; }
  $("#rd-score").textContent = g.score + "/100 · grade " + g.grade;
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
showTab((location.hash || "#overview").slice(1)); renderNext(); load(); renderSetup(); loadVisibility(); renderTrend(); renderReadiness(); renderAccess(); renderFacts(); renderLeads(); setInterval(load, 60000);
`;

export function page(title: string, nonce: string, body: string, script = ""): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2.5" y="2.5" width="12" height="15" rx="2.5" fill="none" stroke="#eceef1" stroke-width="1.6"/><rect x="9.5" y="6.5" width="12" height="15" rx="2.5" fill="#c8f169"/></svg>')}">
<style nonce="${nonce}">${CSS}</style></head><body>${body}${script ? `<script nonce="${nonce}">${script}</script>` : ""}</body></html>`;
}

export function dashboardHtml(host: string, nonce: string, version: string, whiteLabel = false, appNav = false): string {
  const kpi = (id: string, label: string, sub: string) =>
    `<div class="card kpi"><div class="label">${label}</div><div class="num" id="${id}">–</div><div class="sub">${sub}</div></div>`;
  const brand = whiteLabel
    ? `<div class="brand"><span>${esc(host)}</span><span class="host">/ AI visibility</span></div>`
    : `<div class="brand">${LOGO}<span>twinpage</span><span class="host">/ ${esc(host)}</span></div>`;
  const footer = whiteLabel
    ? `<footer><span>${esc(host)} · AI visibility</span><span>No IPs stored · bots get the same content humans see</span></footer>`
    : `<footer><span>twinpage v${esc(version)} · open source · MIT</span><span>No IPs stored · bots get the same content humans see</span></footer>`;
  return page(whiteLabel ? `AI visibility · ${host}` : `Twinpage · ${host}`, nonce, `
<div class="wrap">
<header>
  ${brand}
  <div class="right">
    ${appNav ? `<a class="icon-btn" href="/" title="All your sites">← All sites</a>` : ""}
    <div class="live" id="live"><span class="dot"></span><span>loading…</span></div>
    <div class="seg" role="group" aria-label="Date range"><button data-r="7d">7d</button><button data-r="30d">30d</button><button data-r="90d">90d</button></div>
    <a class="icon-btn" id="pdf" href="/_twinpage/api/report?range=30d" title="Client-ready PDF report for this date range">PDF report</a>
    <button class="icon-btn" id="share" type="button" title="Read-only report link for a client, valid 30 days">Share link</button>
  </div>
</header>
<nav class="tabs" role="tablist" aria-label="Dashboard sections">
  <button data-go="overview" role="tab">Overview</button><button data-go="vis" role="tab">AI visibility</button><button data-go="bots" role="tab">Bots &amp; pages</button><button data-go="fix" role="tab">Fix</button><button data-go="grow" role="tab">Grow</button><button data-go="settings" role="tab">Settings</button>
</nav>

<section data-tab="overview" class="card" id="next" style="margin-bottom:12px">
  <div class="head"><h2>What to do next</h2><span class="vendor" id="next-progress"></span></div>
  <ul class="gaps" id="next-list"></ul>
</section>

<section data-tab="overview" class="kpis">
  <div class="card kpi hero"><div class="label">AI bot visits</div><div class="num"><span id="k-visits">–</span><span class="delta" id="k-delta"></span></div><div class="sub" id="k-prev">&nbsp;</div></div>
  ${kpi("k-twins", "AI-ready pages sent", "clean copies served to AI bots")}
  ${kpi("k-tokens", "Text sent to AI", "tokens (≈ 4 characters each)")}
  ${kpi("k-bots", "Distinct bots", "AI agents & crawlers")}
  ${kpi("k-search", "Search engine visits", "Google & co. see your normal site")}
</section>

<section data-tab="overview" class="card">
  <div class="head"><h2>AI visits per day</h2>
    <div class="legend"><span><i class="sw" style="background:var(--s-on-demand)"></i>On-demand</span><span><i class="sw" style="background:var(--s-search)"></i>Search index</span><span><i class="sw" style="background:var(--s-training)"></i>Training</span><span><i class="sw" style="background:var(--s-other)"></i>Tools (.md)</span></div>
  </div>
  <div style="position:relative"><div class="chart" id="chart"></div><div class="tip" id="tip"></div></div>
</section>

<section data-tab="bots" class="grid2">
  <div class="card"><div class="head"><h2>By bot</h2></div>
    <table id="bots"><thead><tr><th>Bot</th><th>Type</th><th class="n">Visits</th><th class="n">Last</th></tr></thead><tbody></tbody></table></div>
  <div class="card"><div class="head"><h2>Top pages read by AI</h2><span class="vendor" id="k-pages-wrap"><span id="k-pages">–</span> pages</span></div>
    <table id="pages"><thead><tr><th>Page</th><th class="n">Bots</th><th class="n">Visits</th></tr></thead><tbody></tbody></table></div>
</section>

<section data-tab="overview" class="grid2" style="margin-top:12px">
  <div class="card"><div class="head"><h2>Visits from AI answers</h2><span class="vendor"><span id="av-total">–</span> people</span></div>
    <p class="note">People who clicked through to your site from an AI assistant. Daily totals only; no IPs.</p>
    <div class="chips" id="av-sources"></div>
    <p class="note" id="av-ratio" style="margin-top:10px"></p></div>
  <div class="card"><div class="head"><h2>The loop, page by page</h2><span class="vendor">read → cited → visited</span></div>
    <table id="loop"><thead><tr><th>Page</th><th class="n">AI bot reads</th><th class="n">Cited in answers</th><th class="n">AI visits</th></tr></thead><tbody></tbody></table></div>
</section>

<section data-tab="fix" class="grid2" style="margin-top:12px">
  <div class="card" id="ready"><div class="head"><h2>AI readiness</h2><span class="vendor" id="rd-score">checking…</span></div>
    <ul class="gaps" id="rd-checks"></ul></div>
  <div class="card" id="access"><div class="head"><h2>AI bot access</h2><span class="vendor">robots.txt + enforced at the edge</span></div>
    <p class="note" id="ac-note"></p>
    <div class="chips" id="ac-bots"></div></div>
</section>

<section data-tab="grow" class="card" id="reddit" style="margin-top:12px">
  <div class="head"><h2>Reddit threads AI may cite</h2><button class="icon-btn" id="rd-go" type="button">Find threads</button></div>
  <p class="note">Reddit is one of the sites AI answers cite most. Threads about your brand and your tracked topics; answer the ones that fit, honestly and as yourself.</p>
  <ul class="gaps" id="rd-list"></ul>
</section>

<section data-tab="grow" class="card" id="prospect" style="margin-top:12px">
  <div class="head"><h2>Prospect report</h2><span class="vendor">audit any site for a pitch · PDF · max 10 a day</span></div>
  <form class="preview-form" id="pr-form"><label class="field"><input id="pr-url" placeholder="prospect.com" aria-label="Prospect website" required></label><button class="btn" type="submit" id="pr-go">Create PDF</button></form>
  <p class="note" id="pr-msg" role="status">Checks AI readiness and asks ChatGPT and Google's AI three questions suggested from the prospect's own site. Takes about a minute.</p>
</section>

<section data-tab="grow" class="card" id="leads" style="margin-top:12px">
  <div class="head"><h2>Enquiries from AI agents</h2><span class="vendor" id="ld-endpoint"></span></div>
  <ul class="gaps" id="ld-list"></ul>
</section>

<section data-tab="fix" class="card" id="facts" style="margin-top:12px">
  <details><summary class="head" style="cursor:pointer"><h2>What AI should know about you</h2><span class="vendor">your fact sheet · used for structured data, the agent endpoint and checking AI answers</span></summary>
  <form id="facts-form" class="facts-grid"></form>
  <p class="note" id="facts-msg" role="status"></p>
  <div class="head" style="margin-top:18px"><h2>Google Business Profile check</h2><span class="vendor" id="pf-market"></span></div>
  <form class="preview-form" id="pf-form"><label class="field"><input id="pf-q" placeholder="Business name + city (default: from your fact sheet)" aria-label="Business to look up"></label><button class="btn" type="submit">Check profile</button></form>
  <ul class="gaps" id="pf-out"></ul></details>
</section>

<section data-tab="bots" class="card" id="view" style="margin-top:12px">
  <div class="head"><h2>View as AI</h2><span class="vendor">What a bot gets for any page, built live from your origin</span></div>
  <form class="preview-form" id="pv-form">
    <label class="field"><span class="pre">${esc(host)}</span><input id="pv-path" value="/" spellcheck="false" autocomplete="off" aria-label="Path"></label>
    <button class="btn" type="submit">View as AI</button>
  </form>
  <div id="pv-out" hidden>
    <div class="split">
      <div class="pane"><div class="bar2"><span><b>Human</b> · <span id="pv-html-stats"></span></span><a class="btn ghost" id="pv-open" target="_blank" rel="noopener">Open ↗</a></div>
        <iframe id="pv-frame" title="Human page" loading="lazy" referrerpolicy="same-origin"></iframe></div>
      <div class="pane"><div class="bar2"><span><b>AI twin</b> · <span id="pv-md-stats"></span> <span class="savings" id="pv-save"></span></span><button class="btn ghost" id="pv-copy" type="button">Copy</button></div>
        <pre id="pv-md"></pre></div>
    </div>
  </div>
</section>

<section data-tab="vis" class="card" id="vis" style="margin-top:12px">
  <div class="head"><h2>AI visibility</h2><span class="vendor">Do AI assistants mention and cite you? Questions are re-checked weekly.</span></div>
  <div class="vis-rates" id="vis-rates"></div>
  <div class="trend" id="vis-trend"></div>
  <form class="preview-form" id="vis-form" style="margin-bottom:14px">
    <label class="field"><input id="vis-q" placeholder="Add a question your customers ask, e.g. best Framer agency for startups" maxlength="300" aria-label="Question to track"></label>
    <button class="btn" type="submit">Track</button>
    <button class="btn" type="button" id="vis-suggest">Suggest questions from my site</button>
  </form>
  <div class="preview-form" style="margin:-6px 0 14px"><label class="field"><input id="vis-city" placeholder="Optional city, e.g. Austin, TX" maxlength="80" aria-label="City"></label><label class="field"><input id="vis-persona" placeholder="Optional persona, e.g. a startup founder" maxlength="80" aria-label="Persona"></label></div>
  <ul class="gaps sugg" id="vis-sugg"></ul>
  <p class="note" id="vis-msg" role="status"></p>
  <div style="overflow-x:auto"><table id="vis-table"><thead><tr><th>Question</th></tr></thead><tbody></tbody></table></div>
  <h3 class="vis-sub">Competitors &amp; share of voice</h3>
  <form class="preview-form" id="vis-comp-form" style="margin-bottom:10px">
    <label class="field"><input id="vis-comp" placeholder="Competitor name or domain, e.g. acmestudio.com" maxlength="80" aria-label="Competitor"></label>
    <button class="btn" type="submit">Add</button>
  </form>
  <div class="chips" id="vis-comp-list" style="margin-top:0;margin-bottom:10px"></div>
  <table id="vis-sov"><thead><tr><th>Brand</th></tr></thead><tbody></tbody></table>
  <h3 class="vis-sub">Citation gaps: where AI looks for these questions, and you're not there</h3>
  <ul class="gaps" id="vis-gaps"></ul>
</section>

<section data-tab="settings" class="card" style="margin-top:12px">
  <div class="head"><h2>Setup check</h2></div>
  <ul class="checks" id="checks"><li><span class="ic na">–</span><div><div class="k">Checking…</div></div></li></ul>
</section>

${footer}
</div>`, SCRIPT);
}

export function loginHtml(host: string, nonce: string, state: "anonymous" | "bad-token" | "disabled", whiteLabel = false, hosted = false): string {
  if (hosted && state !== "bad-token" && !whiteLabel) {
    return page("Twinpage", nonce, `
<div class="wrap" style="max-width:440px;padding-top:12vh">
  <div class="brand" style="margin-bottom:22px">${LOGO}<span>twinpage</span><span class="host">/ ${esc(host)}</span></div>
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
  <div class="brand" style="margin-bottom:22px">${whiteLabel ? `<span>${esc(host)}</span>` : `${LOGO}<span>twinpage</span><span class="host">/ ${esc(host)}</span>`}</div>
  <div class="card">
    <p style="margin:0 0 16px;color:var(--text-2)">${msg}</p>
    ${state === "disabled" ? "" : `<form method="get" action="/_twinpage" class="preview-form"><label class="field"><input name="token" type="password" placeholder="Token" autocomplete="current-password" aria-label="Dashboard token" required></label><button class="btn" type="submit">Open</button></form>`}
  </div>
</div>`);
}
