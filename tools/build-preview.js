#!/usr/bin/env node
// Builds a NOT-LIVE preview of Version C for hosts that block outside requests (such as a Claude artifact).
// Opens the live page once, records what it loads, and embeds that in one HTML file with the clock
// frozen at capture time and a visible "not live" banner.
//   usage: node tools/build-standalone.js && node tools/build-preview.js [out]     (needs Playwright)
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const out = process.argv[2] || path.join(ROOT, 'dist', 'preview.html');
const html = fs.readFileSync(path.join(ROOT, 'dist', 'maroubra.html'), 'utf8');
const LIVE = /open-meteo\.com|rainviewer\.com|arcgisonline\.com|secdn\.net/;
const key = (u) => u.replace(/([?&])t=\d+$/, '');

// Runs in the page before anything else: answers requests from the recording.
function shim(cap) {
  const key = (u) => String(u).replace(/([?&])t=\d+$/, '');
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(cap.now); }
    static now() { return cap.now; }
  };
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  window.fetch = async (u) => {
    const r = cap.map[key(u)];
    if (!r) throw new TypeError('not in this preview: ' + u);
    return new Response(bytes(cap.bodies[r.b]), { status: 200, headers: { 'Content-Type': r.type, 'Last-Modified': r.lm || '' } });
  };
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  const blank = 'data:' + 'image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true, enumerable: true, get: d.get,
    set(v) {
      const r = cap.map[key(v)];
      d.set.call(this, r ? 'data:' + r.type + ';base64,' + cap.bodies[r.b] : /^https?:/.test(v) ? blank : v);
    },
  });
}

(async () => {
  const server = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(html); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  const cap = { now: Date.now(), map: {}, bodies: [] };
  const seen = new Map();
  const record = async (res) => {
    let req = res.request();
    if (!LIVE.test(req.url()) || res.status() !== 200) return;
    while (req.redirectedFrom()) req = req.redirectedFrom(); // key by the URL the page asked for
    const b64 = (await res.body()).toString('base64');
    if (!seen.has(b64)) { seen.set(b64, cap.bodies.length); cap.bodies.push(b64); }
    cap.map[key(req.url())] = { b: seen.get(b64), type: res.headers()['content-type'].split(';')[0], lm: res.headers()['last-modified'] };
  };
  // Different screen shapes need different map tiles.
  await Promise.all([[1280, 800], [1920, 1080], [412, 915], [844, 390], [1024, 768], [720, 900]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    const pending = [];
    page.on('response', (r) => pending.push(record(r).catch((e) => console.warn('skipped', r.url(), e.message))));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForTimeout(15000);
    await Promise.all(pending);
  }));
  await browser.close(); server.close();
  cap.now = Date.now();

  const has = (s) => Object.keys(cap.map).some((k) => k.includes(s));
  for (const s of ['api.open-meteo.com', 'marine-api', 'weather-maps.json', 'maroubra_north', 'maroubra_south', 'tilecache', 'arcgisonline'])
    if (!has(s)) throw new Error('capture is missing ' + s);

  const when = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(cap.now);
  const head = `<title>Maroubra dashboard preview</title>
<meta name="claude:search" content="Preview of a kitchen beach dashboard for Maroubra, Sydney: two beach cam stills with a clock, temperature, wind in knots, UV, sea conditions and a rain radar map overlaid. A saved snapshot for judging the layout, not live data.">
<style>
/* The transform makes the page's position:fixed parts end above the banner (the burn-in shift also sets it, so no offset here). */
html{overflow:hidden;background:#ffd400}
body{transform:translate(0);height:calc(100vh - 28px)!important;min-height:0!important;overflow:visible!important}
#notlive{position:absolute;z-index:9999;top:100%;left:0;right:0;height:34px;background:#ffd400;color:#000;font:600 14px/28px system-ui,sans-serif;text-align:center;white-space:nowrap}
</style>
<script>(${shim})(${JSON.stringify(cap).replace(/</g, '\\u003c')});</script>`;
  let page = html
    .replace(/<meta http-equiv="refresh"[^>]*>(<!--.*?-->)?\n?/, '')
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace(/<body([^>]*)>/, (m) => `${m}\n<div id="notlive">Not live. Captured ${when}, Sydney</div>`);
  for (const [from, to] of [["'live · '", "'captured · '"], ["'serviceWorker' in navigator", 'false']]) {
    if (!page.includes(from)) throw new Error('source changed, cannot find ' + from);
    page = page.replaceAll(from, to);
  }
  fs.writeFileSync(out, page);
  console.log(`${out} (${(page.length / 1024).toFixed(0)} KB, ${Object.keys(cap.map).length} responses, captured ${when})`);
})().catch((e) => { console.error(e); process.exit(1); });
