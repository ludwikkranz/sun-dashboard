#!/usr/bin/env node
/*
 * Self-test for the dashboard. Serves the site, replays recorded API responses (tests/fixtures),
 * and uses Playwright's fake clock to simulate hours of outages and uptime in seconds.
 *
 *   node tests/run.js              all checks + screenshots into tests/out/
 *   node tests/run.js --live       screenshots against the real APIs (no mocks)
 *
 * Requires Playwright with Chromium available (require('playwright')).
 */
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const LIVE = process.argv.includes('--live');
const RECORDED = +fs.readFileSync(path.join(FIX, 'recorded_at.txt'), 'utf8').trim() * 1000;

// ------------------------------------------------------------------ static server
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

// ------------------------------------------------------------------ mocks
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
function makeWorld() {
  return {
    now: RECORDED, // mirrors the page's fake clock
    weatherDown: false,
    camDown: {},      // id -> true: 503
    camFrozenAt: {},  // id -> fixed Last-Modified time
    hits: {},
  };
}
async function mock(page, world) {
  const hit = (k) => (world.hits[k] = (world.hits[k] || 0) + 1);
  await page.route(/api\.open-meteo\.com/, (r) => {
    const land = r.request().url().includes('cell_selection=land');
    hit(land ? 'inland' : 'weather');
    if (world.weatherDown) return r.fulfill({ status: 503, body: 'down' });
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(FIX, land ? 'inland.json' : 'weather.json')) });
  });
  await page.route(/marine-api\.open-meteo\.com/, (r) => { hit('marine'); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(FIX, 'marine.json')) }); });
  await page.route(/api\.rainviewer\.com/, (r) => { hit('radar'); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(FIX, 'radar.json')) }); });
  await page.route(/tilecache\.rainviewer\.com|arcgisonline\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }));
  await page.route(/beachwatch/, (r) => r.abort());
  await page.route(/secdn\.net/, (r) => {
    const id = r.request().url().split('/play/')[1].split('/')[0];
    hit('cam:' + id);
    if (world.camDown[id]) return r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'down' });
    const lm = world.camFrozenAt[id] || world.now - 20e3;
    r.fulfill({
      status: 200, contentType: 'image/jpeg',
      headers: { 'access-control-allow-origin': '*', 'last-modified': new Date(lm).toUTCString() },
      body: fs.readFileSync(path.join(FIX, id.length % 2 ? 'cam-a.jpg' : 'cam-b.jpg')),
    });
  });
}

// Advance the fake clock in steps, letting real network callbacks (mocked fetches) settle between steps.
async function advance(page, world, ms, step = 30e3) {
  for (let t = 0; t < ms; t += step) {
    const d = Math.min(step, ms - t);
    await page.clock.runFor(d);
    world.now += d;
    await page.waitForTimeout(25);
  }
}

// ------------------------------------------------------------------ test runner
const results = [];
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
async function check(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log('  ✓', name); }
  catch (e) { results.push({ name, ok: false, err: e.message }); console.log('  ✗', name, '\n     ', e.message.split('\n')[0]); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function openPage(browser, file, { world, viewport = { width: 1280, height: 800 }, query = '', clock = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.addInitScript(() => {
    // count object URLs so we can prove cam images are released
    window.__urls = { made: 0, revoked: 0 };
    const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (b) => { window.__urls.made++; return c(b); };
    URL.revokeObjectURL = (u) => { window.__urls.revoked++; return r(u); };
  });
  if (world) await mock(page, world);
  // 5 pm Sydney on the day the fixtures were recorded (the fixture data is "current" then)
  if (clock) await page.clock.install({ time: world ? world.now : Date.now() });
  await page.goto(`http://localhost:${server.address().port}/${file}?nosw${query}`);
  if (clock) await advance(page, world || { now: 0 }, 3000, 500);
  await page.waitForTimeout(800);
  return { page, ctx };
}
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());

(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch();
  console.log(`Fixtures recorded ${new Date(RECORDED).toISOString()}`);

  if (LIVE) {
    for (const f of ['a', 'b', 'c']) {
      const { page, ctx } = await openPage(browser, f + '.html', { clock: false, query: '&theme=day' });
      await page.waitForTimeout(12000);
      await page.screenshot({ path: path.join(OUT, `live-${f}.png`) });
      console.log('  live', f, 'errors:', page.errors.length);
      await ctx.close();
    }
    await browser.close(); server.close(); return;
  }

  console.log('\n1. Every layout renders with data, in day and night, at three screen sizes');
  const sizes = { tablet: { width: 1280, height: 800 }, ipad: { width: 1024, height: 768 }, phone: { width: 844, height: 390 }, portrait: { width: 412, height: 915 } };
  for (const f of ['a', 'b', 'c']) {
    for (const theme of ['day', 'night']) {
      for (const [sz, vp] of Object.entries(sizes)) {
        if (theme === 'night' && sz !== 'tablet') continue;
        await check(`${f}.html ${theme} ${sz}`, async () => {
          const world = makeWorld();
          const { page, ctx } = await openPage(browser, f + '.html', { world, viewport: vp, query: '&theme=' + theme });
          await page.screenshot({ path: path.join(OUT, `${f}-${theme}-${sz}.png`) });
          const temp = await text(page, '[data-f="temp"]');
          assert(/^\d+$/.test(temp), 'temperature not rendered: ' + temp);
          assert(await page.$('.cam img.on'), 'no cam image shown');
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2 || document.documentElement.scrollHeight > innerHeight + 2);
          assert(!overflow, 'page overflows the screen');
          // any text clipped inside cards?
          const clipped = await page.evaluate(() => [...document.querySelectorAll('.card .val, .card .label, .rd .v, .rd .s')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent.trim().slice(0, 30)));
          assert(!clipped.length, 'clipped text: ' + clipped.join(' | '));
          assert(!page.errors.length, 'page errors: ' + page.errors.join('; '));
          await ctx.close();
        });
      }
    }
  }

  console.log('\n2. Weather API outage: values marked stale, retries back off, recovery is automatic');
  await check('stale → old data → recovers', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    const card = '.now[data-stale-of="weather"]';
    assert(!(await page.$eval(card, (e) => e.className)).includes('stale'), 'fresh data already marked stale');
    world.weatherDown = true;
    const before = world.hits.weather || 0;
    await advance(page, world, 40 * 60e3);
    assert((await page.$eval(card, (e) => e.className)).includes('stale'), 'not marked stale after 40 min of failures');
    const retries = world.hits.weather - before;
    assert(retries >= 4 && retries <= 12, `backoff looks wrong: ${retries} retries in 40 min`);
    assert((await text(page, '[data-age-of="weather"]')).includes('retrying'), 'age line does not say retrying');
    await advance(page, world, 3 * 3600e3, 60e3);
    assert((await page.$eval(card, (e) => e.className)).includes('very-stale'), 'not marked very-stale after 3.7 h');
    // values must still be visible (last known), not blanked
    assert(/^\d+$/.test(await text(page, '[data-f="temp"]')), 'last known value was blanked');
    world.weatherDown = false;
    await advance(page, world, 11 * 60e3);
    const cls = await page.$eval(card, (e) => e.className);
    assert(!cls.includes('stale'), 'still stale 11 min after API came back: ' + cls);
    console.log(`     (${retries} retries during the first 40 min outage)`);
    await ctx.close();
  });

  await check('back online event triggers an immediate refresh', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    world.weatherDown = true;
    await advance(page, world, 20 * 60e3);
    world.weatherDown = false;
    const n = world.hits.weather;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(500);
    assert(world.hits.weather > n, 'no refresh on online event');
    await ctx.close();
  });

  await check('reload while offline still shows last known data (cache)', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    world.weatherDown = true;
    await page.reload();
    await advance(page, world, 3000, 500);
    assert(/^\d+$/.test(await text(page, '[data-f="temp"]')), 'no cached temperature after reload');
    await ctx.close();
  });

  console.log('\n3. Cameras: failover, frozen detection, return to preferred cam');
  await check('dead cam → backup cam → back to preferred after recovery', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    assert((await text(page, '[data-cam-label]')) === 'Maroubra North', 'not starting on Maroubra North');
    world.camDown.maroubra_north = true;
    await advance(page, world, 3 * 60e3, 5e3);
    const lbl = await text(page, '[data-cam-label]');
    assert(lbl.includes('Maroubra South') && lbl.includes('backup'), 'did not fail over, label: ' + lbl);
    world.camDown.maroubra_north = false;
    await advance(page, world, 6 * 60e3, 10e3);
    assert((await text(page, '[data-cam-label]')) === 'Maroubra North', 'did not return to preferred cam');
    await ctx.close();
  });

  await check('frozen cam (image stops updating) → backup', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    world.camFrozenAt.maroubra_north = world.now - 30e3;
    await advance(page, world, 8 * 60e3, 10e3);
    const lbl = await text(page, '[data-cam-label]');
    assert(lbl.includes('backup'), 'frozen cam not replaced, label: ' + lbl);
    await ctx.close();
  });

  await check('all cams down → clear offline status, slow retries, no crash', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    Object.keys({ maroubra_north: 1, maroubra_south: 1, coogee_beach: 1, malabar_beach: 1, clovelly_east: 1 }).forEach((k) => (world.camDown[k] = true));
    const n0 = Object.entries(world.hits).filter(([k]) => k.startsWith('cam:')).reduce((a, [, v]) => a + v, 0);
    await advance(page, world, 60 * 60e3, 30e3);
    const n1 = Object.entries(world.hits).filter(([k]) => k.startsWith('cam:')).reduce((a, [, v]) => a + v, 0);
    const status = await text(page, '[data-cam-status]');
    assert(/offline|reconnecting|frozen/.test(status), 'status does not show a problem: ' + status);
    assert(n1 - n0 < 120, `too many cam requests while all down: ${n1 - n0}/hour`);
    assert(!page.errors.length, page.errors.join(';'));
    console.log(`     (${n1 - n0} cam requests in an hour with every cam down; status "${status}")`);
    await ctx.close();
  });

  console.log('\n3b. Version C: two Maroubra cams, split and swipe');
  await check('C split: both Maroubra cams shown; a dead one is backed up by another beach, not duplicated', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const labels = await page.$$eval('[data-cam-label]', (els) => els.map((e) => e.textContent));
    assert(labels.join() === 'Maroubra North,Maroubra South', 'labels: ' + labels);
    world.camDown.maroubra_north = true;
    await advance(page, world, 3 * 60e3, 5e3);
    const l2 = await page.$$eval('[data-cam-label]', (els) => els.map((e) => e.textContent));
    assert(!l2[0].includes('Maroubra') && l2[0].includes('backup') && l2[1] === 'Maroubra South', 'labels: ' + l2);
    await ctx.close();
  });

  await check('C swipe: drag switches cams, choice survives a reload', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world, query: '&view=swipe' });
    const pos = () => page.$eval('#track', (e) => e.style.transform);
    assert((await pos()) === 'translateX(0%)', 'not starting on North: ' + (await pos()));
    await page.mouse.move(900, 400); await page.mouse.down(); await page.mouse.move(500, 400, { steps: 5 }); await page.mouse.up();
    assert((await pos()) === 'translateX(-50%)', 'swipe left did not move to South: ' + (await pos()));
    await page.mouse.move(600, 400); await page.mouse.down(); await page.mouse.move(580, 400); await page.mouse.up();
    assert((await pos()) === 'translateX(-50%)', 'a 20px nudge should not switch: ' + (await pos()));
    await page.reload(); await advance(page, world, 2000, 500);
    assert((await pos()) === 'translateX(-50%)', 'choice lost after reload');
    await page.keyboard.press('ArrowRight');
    assert((await pos()) === 'translateX(0%)', 'arrow key did not wrap back to North');
    await ctx.close();
  });

  await check('C swipe: if the cam on screen dies, it switches to the working Maroubra cam', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world, query: '&view=swipe' });
    world.camDown.maroubra_north = true;
    await advance(page, world, 3 * 60e3, 5e3);
    const pos = await page.$eval('#track', (e) => e.style.transform);
    assert(pos === 'translateX(-50%)', 'did not switch to South: ' + pos);
    await ctx.close();
  });

  await check('C shows wind in knots with a direction arrow', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const r = await page.evaluate(() => ({ kn: document.querySelector('[data-f="windKn"]').textContent, unit: document.querySelector('[data-f="windKn"]').nextElementSibling.textContent, arrow: !!document.querySelector('.wind-arrow svg g[transform^="rotate"]'), tide: !!document.querySelector('[data-f^="tide"]') }));
    const w = JSON.parse(fs.readFileSync(path.join(FIX, 'weather.json'))).current.wind_speed_10m;
    assert(+r.kn === Math.round(w / 1.852) && r.unit === 'kn', JSON.stringify(r) + ' expected ' + Math.round(w / 1.852));
    assert(r.arrow && !r.tide, JSON.stringify(r));
    await ctx.close();
  });

  console.log('\n4. Long uptime');
  await check('12 h simulated run: memory-relevant counters stay flat', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    await advance(page, world, 60 * 60e3, 30e3);
    const m1 = await page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, urls: window.__urls.made - window.__urls.revoked, layers: document.querySelectorAll('.leaflet-layer').length }));
    await advance(page, world, 11 * 3600e3, 60e3);
    const m2 = await page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, urls: window.__urls.made - window.__urls.revoked, made: window.__urls.made, layers: document.querySelectorAll('.leaflet-layer').length }));
    assert(m2.urls <= 3, `object URLs leaking: ${m2.urls} alive of ${m2.made}`);
    assert(m2.nodes < m1.nodes * 1.1 + 20, `DOM growing: ${m1.nodes} → ${m2.nodes}`);
    assert(m2.layers <= m1.layers + 1, `map layers growing: ${m1.layers} → ${m2.layers}`);
    console.log(`     (DOM ${m1.nodes}→${m2.nodes} nodes, ${m2.made} cam images, ${m2.urls} alive, map layers ${m1.layers}→${m2.layers})`);
    await ctx.close();
  });

  await check('nightly reload happens once, after 03:30 Sydney time', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    let loads = 0;
    page.on('load', () => loads++);
    // recorded ~5 pm; 03:30 is ~10.5 h later
    await advance(page, world, 12 * 3600e3, 5 * 60e3);
    await page.waitForTimeout(1500);
    const lr = await page.evaluate(() => JSON.parse(localStorage.getItem('sd:v1:lastReload') || 'null'));
    assert(loads === 1 && lr && lr.reason === 'nightly', `loads=${loads} lastReload=${JSON.stringify(lr)}`);
    await ctx.close();
  });

  await check('night theme switches on automatically after sunset', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    await advance(page, world, 4 * 3600e3, 5 * 60e3);
    const after = await page.evaluate(() => document.documentElement.dataset.theme);
    assert(before === 'day' && after === 'night', `${before} → ${after}`);
    await ctx.close();
  });

  console.log('\n5. Unit checks');
  await check('tide extrema, wind relation, UV categories', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'a.html', { world });
    const r = await page.evaluate(() => {
      const hourly = Array.from({ length: 48 }, (_, i) => ({ t: i * 3600e3, sea_level_height_msl: Math.sin((i / 12.42) * 2 * Math.PI) }));
      const tides = SD._test.findTides(hourly);
      return {
        n: tides.length, firstHigh: tides.find((t) => t.type === 'high'),
        off: SD.windRelation(285), on: SD.windRelation(105), cross: SD.windRelation(15),
        uv: [0, 3, 6, 8, 11].map((u) => SD.uvCategory(u).label),
      };
    });
    assert(r.n === 7, 'expected 7 tide turns in 48 h, got ' + r.n);
    assert(Math.abs(r.firstHigh.t / 3600e3 - 3.105) < 0.15, 'first high off: ' + r.firstHigh.t / 3600e3);
    assert(r.off === 'offshore' && r.on === 'onshore' && r.cross === 'cross-shore', JSON.stringify(r));
    assert(r.uv.join() === 'Low,Moderate,High,Very high,Extreme', r.uv.join());
    await ctx.close();
  });

  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots in tests/out/`);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
})();
