export const MARKETING = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Acme Plumbing &amp; Heating | Leeds</title>
  <meta name="description" content="Same-day plumbing in Leeds. Fixed prices, no call-out fee.">
  <meta property="og:title" content="Acme Plumbing">
  <link rel="canonical" href="/">
  <style>.hero{color:red}</style>
  <script>window.track = function(){ console.log("SECRET_SCRIPT_TEXT") }</script>
  <script type="application/ld+json">{"@type":"Organization","name":"LDJSON_ONLY"}</script>
</head>
<body>
  <div id="cookie-banner">We use cookies COOKIE_TEXT <button>Accept</button></div>
  <header><a href="/">Acme</a><nav><a href="/about">About</a><a href="/pricing">Pricing NAV_TEXT</a></nav></header>
  <main>
    <h1>Emergency plumbers in Leeds</h1>
    <p>We fix leaks, boilers and blocked drains. Call <a href="tel:+441130000000">0113 000 0000</a> or <a href="/contact">book online</a>.</p>
    <h2>Prices</h2>
    <table>
      <tr><th>Service</th><th>Price</th></tr>
      <tr><td>Boiler service</td><td>£89</td></tr>
      <tr><td>Leak repair</td><td>from £65</td></tr>
    </table>
    <h2>Why us</h2>
    <ul><li>No call-out fee</li><li>Gas Safe registered</li><li>5-star reviews on Google</li></ul>
    <img src="/img/van.jpg" alt="Our blue van outside a customer's house">
    <img src="/img/spacer.gif" alt="">
    <img src="/img/deco.png">
    <div aria-hidden="true">MARQUEE_DUPLICATE</div>
    <div style="display:none">HIDDEN_TEXT</div>
    <form><input name="email" placeholder="FORM_PLACEHOLDER"><button>Subscribe BUTTON_TEXT</button></form>
    <aside>Related posts ASIDE_TEXT</aside>
    <svg><title>SVG_TITLE</title><path d="M0 0"/></svg>
  </main>
  <footer>© 2026 Acme Ltd FOOTER_TEXT</footer>
  <noscript>NOSCRIPT_TEXT</noscript>
</body>
</html>`;

export const MARKETING_JUNK = [
  "SECRET_SCRIPT_TEXT", "LDJSON_ONLY", "COOKIE_TEXT", "NAV_TEXT", "MARQUEE_DUPLICATE", "HIDDEN_TEXT",
  "FORM_PLACEHOLDER", "BUTTON_TEXT", "ASIDE_TEXT", "SVG_TITLE", "FOOTER_TEXT", "NOSCRIPT_TEXT", ".hero",
];

/** Blog post with no <main>; article header/footer must survive. */
export const ARTICLE = `<html lang="en-GB"><head><title>How to bleed a radiator</title>
<meta property="og:description" content="A five minute job with a radiator key.">
<meta property="article:modified_time" content="2026-11-02T10:00:00Z">
<base href="https://example.com/blog/"></head>
<body><div class="topbar">Free quotes TOPBAR</div>
<article><header><h1>How to bleed a radiator</h1><p>By Sam, plumber</p></header>
<p>Turn the heating off and wait for the radiator to cool down. This matters because hot water can scald you.</p>
<ol><li>Find the bleed valve at the top corner.</li><li>Hold a cloth under it.</li><li>Turn the key a quarter turn.</li></ol>
<pre><code>valve: 1/4 turn anticlockwise</code></pre>
<p>Read <a href="step-2">part two</a> next. Prices *start* at £5 for a key_ring.</p>
<footer>Filed under DIY</footer></article>
<footer>SITE_FOOTER</footer></body></html>`;

/** Framer-style SSR: three breakpoint variants of the same block. */
export const FRAMER = `<html lang="en"><head><title>Studio</title><meta name="description" content="Design studio."></head>
<body><div id="main">
<div class="framer-nav" data-framer-name="Navigation">Work About FRAMER_NAV</div>
<div class="ssr-variant hidden-desktop"><h1>We design brands that people remember</h1></div>
<div class="ssr-variant hidden-tablet"><h1>We design brands that people remember</h1></div>
<div class="ssr-variant hidden-phone"><h1>We design brands that people remember</h1></div>
<p>Independent studio in Bristol working with founders on identity, websites and product. We have shipped over forty launches since 2019 and we answer every email within a day.</p>
<a href="./work/acme"><h3>Acme rebrand</h3><p>Identity system for a plumbing company.</p></a>
<div data-framer-name="Footer">FRAMER_FOOTER</div>
</div></body></html>`;

export const SPA_SHELL = `<!doctype html><html><head><title>App</title><script src="/app.js"></script></head><body><div id="root"></div></body></html>`;
