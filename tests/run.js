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
// A made-up storm on the radar: a round shower 40 km wide, west of Maroubra, moving east 12 and south 4 zoom-7 pixels per picture.
const STORM = { x: 117.3 * 512, y: 76.6 * 512, dx: 12, dy: 4, r: 40 }, stormTiles = new Map();
function stormTile(url) {
  const [, p, z, x, y] = url.match(/(\/v2\/radar\/[^/]+)\/512\/(\d+)\/(\d+)\/(\d+)\//), i = JSON.parse(fs.readFileSync(path.join(FIX, 'radar.json'))).radar.past.slice(-7).findIndex((f) => f.path === p), key = [i, z, x, y].join();
  if (stormTiles.has(key)) return stormTiles.get(key);
  const k = Math.pow(2, 7 - z), raw = Buffer.alloc(512 * 2049); let wet = false;
  for (let v = 0; v < 512; v++) for (let u = 0; u < 512; u++) {
    const d = Math.hypot((x * 512 + u) * k - STORM.x - i * STORM.dx, (y * 512 + v) * k - STORM.y - i * STORM.dy);
    if (d < STORM.r) { raw.writeUInt32BE(d < STORM.r / 2 ? 0xffee00ff : 0x0077aaff, v * 2049 + 1 + u * 4); wet = true; } // 35 and 25 dBZ
  }
  const zlib = require('zlib'), part = (t, b) => { const o = Buffer.alloc(b.length + 12); o.writeUInt32BE(b.length); o.write(t, 4); b.copy(o, 8); o.writeUInt32BE(zlib.crc32(o.subarray(4, b.length + 8)), b.length + 8); return o; };
  const head = Buffer.from([0, 0, 2, 0, 0, 0, 2, 0, 8, 6, 0, 0, 0]);
  const png = wet ? Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]) : PNG1;
  stormTiles.set(key, png);
  return png;
}
async function mock(page, world) {
  const hit = (k) => (world.hits[k] = (world.hits[k] || 0) + 1);
  await page.route(/api\.open-meteo\.com/, (r) => {
    const url = r.request().url(), json = (o) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (url.includes('cell_selection=sea') && !url.includes('marine')) { // Botany Bay wind, in knots
      hit('kite');
      const w = JSON.parse(fs.readFileSync(path.join(FIX, 'weather.json'))), kn = (v) => (Array.isArray(v) ? v.map((x) => x / 1.852) : v / 1.852);
      const conv = (o) => ({ time: o.time, wind_speed_10m: kn(o.wind_speed_10m), wind_gusts_10m: kn(o.wind_gusts_10m), wind_direction_10m: o.wind_direction_10m, weather_code: o.weather_code });
      const one = { current: conv(w.current), hourly: conv(w.hourly) };
      return json([one, one]);
    }
    const land = url.includes('cell_selection=land');
    hit(land ? 'inland' : 'weather');
    if (world.weatherDown) return r.fulfill({ status: 503, body: 'down' });
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(FIX, land ? 'inland.json' : 'weather.json')) });
  });
  await page.route(/marine-api\.open-meteo\.com/, (r) => { hit('marine'); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(FIX, 'marine.json')) }); });
  await page.route(/api\.rainviewer\.com/, (r) => { hit('radar'); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(FIX, 'radar.json')) }); });
  await page.route(/tilecache\.rainviewer\.com|arcgisonline\.com/, (r) => {
    const storm = world.storm && r.request().url().includes('tilecache'); if (storm) hit('stormTile');
    r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: storm ? stormTile(r.request().url()) : PNG1 });
  });
  await page.route(/beachwatch/, (r) => r.abort());
  await page.route(/secdn\.net/, (r) => {
    const id = r.request().url().split('/play/')[1].split('/')[0];
    hit('cam:' + id);
    if (world.camDown[id]) return r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'down' });
    const lm = world.camFrozenAt[id] || world.now - 20e3;
    r.fulfill({
      status: 200, contentType: 'image/jpeg',
      headers: { 'access-control-allow-origin': '*', 'last-modified': new Date(lm).toUTCString() },
      body: fs.readFileSync(path.join(FIX, fs.existsSync(path.join(FIX, id + '.jpg')) ? id + '.jpg' : id.length % 2 ? 'cam-a.jpg' : 'cam-b.jpg')),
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
          const overflow = await page.evaluate(() => { const m = document.querySelector('.screen'), d = m || document.documentElement; return document.documentElement.scrollWidth > innerWidth + 2 || d.scrollHeight > (m ? m.clientHeight : innerHeight) + 2 || (m && m.getBoundingClientRect().bottom > innerHeight); });
          assert(!overflow, 'page overflows the screen');
          // any text clipped inside cards?
          const clipped = await page.evaluate(() => [...document.querySelectorAll('.card .val, .card .label, .rd .v, .rd .s, .rate .label, .rate .why, .rate .next')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent.trim().slice(0, 30)));
          assert(!clipped.length, 'clipped text: ' + clipped.join(' | '));
          if (f === 'c') {
            const hits = await page.evaluate(() => {
              const els = [...document.querySelectorAll('.stage, .clockbox .date, .clockbox .rainline, .rate, .rd .v > *, .rd .s, .rd .label, .ages')].concat([...document.querySelectorAll('.btn, .dots, .slide:first-child .cam-name, .slide:first-child .cam-status')]);
              const box = els.map((e) => { const r = document.createRange(); r.selectNodeContents(e); const a = e.matches('.stage, .rate, .btn, .dots') ? e.getBoundingClientRect() : r.getBoundingClientRect(); return { e, a }; }).filter((x) => x.a.width && x.a.right > 0 && x.a.left < innerWidth);
              const out = [];
              box.forEach((p, i) => box.slice(i + 1).forEach((q) => { if (p.e.contains(q.e) || q.e.contains(p.e)) return; const w = Math.min(p.a.right, q.a.right) - Math.max(p.a.left, q.a.left), h = Math.min(p.a.bottom, q.a.bottom) - Math.max(p.a.top, q.a.top); if (w > 2 && h > 4 && !(p.e.closest('.rd') && p.e.closest('.rd') === q.e.closest('.rd'))) out.push((p.e.className || p.e.id) + ' x ' + (q.e.className || q.e.id) + ' ' + q.e.textContent.trim().slice(0, 15)); }));
              document.querySelectorAll('.rate').forEach((c) => { if (c.scrollHeight > c.clientHeight + 2) out.push('overfull ' + c.id); if (c.querySelector('.meter').clientHeight < 3) out.push('squashed meter ' + c.id); });
              return out;
            });
            assert(!hits.length, 'overlaps: ' + hits.join(' | '));
          }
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

  console.log('\n3b. Version C: one picture at a time, radar, ratings');
  const shown = (page) => page.evaluate(() => { const i = Math.round(-parseFloat(document.querySelector('#track').style.transform.match(/-?[\d.]+/)[0]) / 100), s = document.querySelectorAll('#track > *')[i]; const l = s.querySelector('[data-cam-label]'); return l ? l.textContent : 'radar'; });
  await check('C arrows step through all five cams, and wrap', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const seen = [await shown(page)];
    for (let i = 0; i < 5; i++) { await page.click('#next'); seen.push(await shown(page)); }
    assert(seen.join() === 'Maroubra North,Maroubra South,Malabar,Little Bay,Yarra Bay,Maroubra North', seen.join());
    await page.click('#prev'); assert((await shown(page)) === 'Yarra Bay', 'left arrow did not wrap back');
    assert(!page.errors.length, page.errors.join('; '));
    await ctx.close();
  });

  await check('C swipe and zoom: drag switches, zoomed drag pans, choice survives a reload', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const drag = async (dx) => { await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(500 + dx, 300, { steps: 5 }); await page.mouse.up(); };
    await drag(-300); assert((await shown(page)) === 'Maroubra South', 'swipe did not switch: ' + (await shown(page)));
    await drag(-20); assert((await shown(page)) === 'Maroubra South', 'a 20px nudge should not switch');
    await page.click('#zin'); await page.click('#zin');
    const tf = () => page.$$eval('.zoomer', (e) => e[1].style.transform);
    const z = await tf(); assert(/scale\(2\.25\)/.test(z), 'zoom: ' + z);
    await drag(-200); assert((await shown(page)) === 'Maroubra South' && (await tf()) !== z, 'zoomed drag should pan, not switch');
    await page.click('#zout'); await page.click('#zout'); assert((await tf()) === '', 'did not zoom back out: ' + (await tf()));
    await page.reload(); await advance(page, world, 2000, 500);
    assert((await shown(page)) === 'Maroubra South', 'choice lost after reload');
    await ctx.close();
  });

  await check('C dead cam: shows a working one, then returns', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    world.camDown.maroubra_north = true;
    await advance(page, world, 3 * 60e3, 5e3);
    assert((await shown(page)) === 'Maroubra South', 'did not switch: ' + (await shown(page)));
    world.camDown.maroubra_north = false;
    await advance(page, world, 11 * 60e3, 15e3);
    assert((await shown(page)) === 'Maroubra North', 'did not return: ' + (await shown(page)));
    await ctx.close();
  });

  await check('C radar: relative times from -60 to +120, zooms, only loads radar pictures when shown', async () => {
    const world = makeWorld(); world.storm = true;
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    assert(!world.hits.stormTile, 'radar pictures fetched while hidden');
    await page.mouse.move(400, 300); await page.mouse.wheel(0, 3000); await page.waitForTimeout(400); await advance(page, world, 1500, 500); await page.waitForTimeout(300);
    assert(await page.evaluate(() => scrollY > 300), 'page did not scroll');
    const labels = await page.$$eval('#line button', (b) => b.map((x) => x.textContent).filter(Boolean));
    assert(labels.join() === '−60,−30,Now,+30,+60,+90,+120', labels.join());
    await page.click('#line button[aria-label^="+30 "]');
    assert((await text(page, '#frame')) === '+30 min · chance of rain', await text(page, '#frame'));
    assert(await page.isVisible('.key .k2') && !(await page.isVisible('.key .k1')), 'the key should explain the chance colours');
    const zoom = () => page.$$eval('#radar img.leaflet-tile', (e) => Math.max(...e.map((x) => +x.src.match(/tile\/(\d+)/)[1])));
    const z0 = await zoom(); await page.click('#rin'); await page.waitForTimeout(300); assert((await zoom()) === z0 + 1, 'map did not zoom');
    assert((await page.$$('#rainTable tr')).length === 25, 'no hourly rain');
    await page.hover('#rainBox', { position: { x: 300, y: 100 } });
    assert(/^\d+[ap]m: \d+% chance, [\d.]+ mm$/.test(await text(page, '#tip')), 'tooltip: ' + (await text(page, '#tip')));
    for (const v of [[1280, 800], [412, 915]]) { await page.setViewportSize({ width: v[0], height: v[1] }); await page.evaluate(() => scrollTo(0, 1e5)); await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, `c-radar-${v[0]}.png`) }); }
    assert(await page.$eval('#play', (e) => e.getAttribute('aria-label')) === 'Play', 'tapping a time should pause');
    const f0 = await text(page, '#frame'); await advance(page, world, 3000, 500); assert((await text(page, '#frame')) === f0, 'moved while paused');
    await page.click('#play'); await advance(page, world, 1500, 500); assert((await text(page, '#frame')) !== f0, 'did not play');
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400); await page.waitForTimeout(500); const n = world.hits.stormTile; await advance(page, world, 65 * 60e3, 60e3);
    assert(world.hits.stormTile === n, 'still loading radar pictures after leaving the radar');
    assert(!page.errors.length, page.errors.join('; '));
    await ctx.close();
  });

  await check('C ratings: crowd from the pictures, surf and kite from the forecast', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const score = (id) => page.$eval(`#${id} .v`, (e) => parseInt(e.textContent, 10));
    const north = await score('rBusy'); await page.click('#next'); const south = await score('rBusy');
    assert(north >= 8 && south >= 2 && south <= 5, `packed North=${north}, quieter South=${south}`);
    assert((await score('rKite')) >= 8, 'NE 21 kn should be a great kite day: ' + (await text(page, '#rKite')));
    const surf = await score('rSurf'); assert(surf >= 1 && surf <= 5, 'windy, crowded surf: ' + (await text(page, '#rSurf')));
    await ctx.close();
  });

  await check('C crowd scale learns from history and ignores one-off spikes', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const r = await page.evaluate(() => {
      const d = SD.crowd._days(), id = 'maroubra_north', before = SD.crowd.toScore(id, 0.3);
      d[id] = Array.from({ length: 200 }, (_, i) => ['d' + i, 0.04, 0.2]); d[id][50][2] = 0.95;
      const spike = SD.crowd.toScore(id, 0.3);
      d[id].forEach((x, i) => { if (i % 10 === 0) x[2] = 0.6; });
      return { before, spike, busier: SD.crowd.toScore(id, 0.3), empty: SD.crowd.toScore(id, 0.02) };
    });
    assert(r.spike >= r.before - 1 && r.busier < r.before - 2 && r.empty === 0, JSON.stringify(r));
    await ctx.close();
  });

  await check('C rating rules: surf and kite scenarios, rain wording', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const r = await page.evaluate(() => {
      const s = (o) => Math.round(SD.rate.surf(Object.assign({ swellH: 0.7, swellP: 9, swellDir: 110, wind: 5, windDir: 285, crowd: 2 }, o)).score);
      const kr = (wind, dir, gust, u) => { const w = { wind, dir, gust: gust || wind * 1.2, code: 1 }; return SD.rate.kite({ bay: w, umina: Object.assign({}, w, u) }); };
      const k = (...a) => Math.round(kr(...a).score), sp = (...a) => kr(...a).spot;
      const now = Math.ceil(Date.now() / 3600e3) * 3600e3 - 1800e3, hr = (i, mm, p) => ({ t: now + 1800e3 + i * 3600e3, precipitation: mm, precipitation_probability: p });
      return {
        ideal: s({}), chop: s({ wind: 18, windDir: 105 }), big: s({ swellH: 2.2, swellP: 12 }), crowded: s({ crowd: 10 }), flat: s({ swellH: 0.05 }),
        // usual day; big and lined up; big but too easterly, too southerly; big with onshore wind; medium, onshore; big and crowded
        surfAt: [{}, { swellDir: 145 }, { swellDir: 100 }, { swellDir: 185 }, { swellDir: 145, wind: 20, windDir: 135 }, { swellH: 1.2, swellDir: 145, wind: 9, windDir: 220 }, { swellDir: 145, crowd: { Maroubra: 1, Malabar: 10 } }].map((o, i) => [i ? Object.assign({ swellH: 2.6, swellP: 11, windDir: 250 }, o) : o]).map(([o]) => { const q = SD.rate.surfPick(Object.assign({ swellH: 0.7, swellP: 9, swellDir: 110, wind: 5, windDir: 285, crowd: null }, o)); return q.spot + ' ' + Math.round(q.score); }).join(),
        ne: k(22, 45), light: k(11, 45), gale: k(38, 45), west: k(22, 290), spots: [sp(22, 45), sp(22, 106), sp(22, 180), sp(22, 225), sp(22, 290), sp(10, 160, 12, { wind: 22, gust: 26 }), sp(17, 170, 20, { wind: 21, gust: 24 }), sp(10, 160, 12, { wind: 21, gust: 24 })].join(), south: k(22, 180), gusty: k(20, 45, 36),
        dry: SD.rate.rainText([hr(0, 0, 5), hr(1, 0, 5)], now), later: SD.rate.rainText([hr(0, 0, 5), hr(1, 1, 80)], now), wet: SD.rate.rainText([hr(0, 1, 90), hr(1, 0, 5)], now),
        sums: [[0, 0, 0], [0, 2, 2], [2, 0, 2]].map((m) => SD.rate.rainSummary(SD.rate.rainHours(m.map((x, i) => hr(i, x, x ? 80 : 5)), now, 24)).replace(/\d+(:\d+)?[ap]m/g, 'T')).join('|'),
      };
    });
    assert(r.ideal >= 9 && r.chop <= 3 && r.big <= 1 && r.crowded < r.ideal - 2 && r.flat === 0, JSON.stringify(r));
    console.log('     (' + r.surfAt + ')');
    assert(/^Maroubra (9|10),Malabar (8|9|10),Maroubra \d,Maroubra \d,Maroubra \d,Maroubra \d,Malabar [4-7]$/.test(r.surfAt), r.surfAt);
    assert(r.ne === 10 && r.light === 0 && r.gale === 0 && r.west === 0 && r.gusty < 7, JSON.stringify(r));
    assert(r.spots === 'Monterey,Monterey,Monterey,Yarra Bay,,Umina,Monterey,', r.spots);
    assert(r.south === 10, 'southerly at Monterey: ' + r.south);
    assert(r.sums === 'Dry for the next 24 hours|Rain from T to T, about 4 mm|Rain now to T, then more later, about 4 mm', r.sums);
    assert(/^No rain/.test(r.dry) && /from/.test(r.later) && /until/.test(r.wet), JSON.stringify(r));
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

  await check('C radar colours: RainViewer pixels become BOM colours', async () => {
    const world = makeWorld();
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const r = await page.evaluate(() => { const h = (...a) => { const c = SD.radarColours.toBom(...a); return c < 0 ? 'none' : c.toString(16).padStart(6, '0'); }; return [h(0x82, 0x7b, 0x69, 0x49), h(0x88, 0xdd, 0xee, 255), h(0, 0x55, 0x88, 255), h(255, 0xee, 0, 255), h(0xc1, 0, 0, 255), h(255, 255, 255, 255)].join(); });
    // 0 dBZ nothing, 15 dBZ 0.3 mm/h, 30 dBZ 2.7, 35 dBZ 5.6, 50 dBZ 49, 65 dBZ hail
    assert(r === 'none,f5f5ff,1414ff,00d8c3,ff9600,280000', r);
    await ctx.close();
  });

  await check('C radar forecast: the storm keeps moving the way it was going, instead of vanishing', async () => {
    const world = makeWorld(); world.storm = true;
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const got = await page.evaluate(async () => {
      const R = SD.radarColours, r = SD.state.radar.data, bases = r.frames.map((f) => r.host + f.path), m = R._motion(bases), out = [];
      for (const steps of [0.001, 3, 6, 12]) { // centre of the rain, in zoom-7 world pixels
        let n = 0, X = 0, Y = 0;
        for (const tx of [117, 118]) for (const ty of [76, 77]) { const f = await R._forecast(bases[6], m, steps, 7, tx, ty); if (f) f.forEach((v, i) => { if (v > 40) { n++; X += tx * 512 + (i % 512); Y += ty * 512 + ((i / 512) | 0); } }); }
        out.push([steps, n, X / n, Y / n]);
      }
      return { out, still: await R._motion(bases.map(() => bases[6])).then((q) => [q.all.x, q.all.y]) };
    });
    const [now, ...later] = got.out;
    assert(Math.abs(now[2] - STORM.x - 6 * STORM.dx) < 2, 'now: ' + now);
    later.forEach(([st, n, x, y]) => {
      assert(Math.abs(n / now[1] - 1) < 0.1, `rain area changed at +${st * 10}: ${now[1]} to ${n}`);
      assert(Math.hypot(x - now[2] - st * STORM.dx, y - now[3] - st * STORM.dy) < 2 + st, `+${st * 10} min is off: moved ${x - now[2]}, ${y - now[3]}`);
    });
    assert(Math.hypot(...got.still) < 0.05, 'a storm that stands still should stay: ' + got.still);
    await page.evaluate(() => scrollTo(0, 1e5)); await page.waitForTimeout(400); await page.click('#line button[aria-label^="+60 "]');
    const wet = () => page.evaluate(() => { const l = [...document.querySelectorAll('#radar .rainlayer')].find((e) => +e.style.opacity > 0); return [...l.querySelectorAll('canvas')].reduce((s, c) => s + c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 0).length, 0); });
    let px = 0; for (let i = 0; i < 40 && !px; i++) { await advance(page, world, 200, 50); await page.waitForTimeout(150); px = await wet(); }
    assert(px > 1000, 'nothing drawn at +60 min');
    assert(!page.errors.length, page.errors.join('; '));
    await ctx.close();
  });

  const drawn = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('#radar .rainlayer')].find((e) => +e.style.opacity > 0); return l ? [...l.querySelectorAll('canvas')].reduce((s, c) => s + c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 0).length, 0) : 0; });

  await check('C STOMPS: the chance of rain is highest where the storm is heading', async () => {
    const world = makeWorld(); world.storm = true;
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    const got = await page.evaluate(async (storm) => { // ask the nets directly: same storm, same way of calling as js/radar.js
      const S = SD.stomps, B = SD.config.beach, W = 1536, x0 = 116 * 512, y0 = 75 * 512, pic = (i) => { const a = new Uint8Array(W * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const d = Math.hypot(x0 + x - storm.x - i * storm.dx, y0 + y - storm.y - i * storm.dy); if (d < storm.r) a[y * W + x] = d < storm.r / 2 ? 105 : 75; } return a; };
      const flat = (v) => new Array(25).fill(v), P = S.places(B.lat, B.lon);
      const out = await S.run({ lat: B.lat, lon: B.lon, time: 1798000000, pics: [6, 5, 3, 1].map(pic), x0, y0, w: W, motion: { u: flat(storm.dx / 4), v: flat(storm.dy / 4), n: 384 }, mx: x0 / 4, my: y0 / 4, coarse: 4 });
      return out.map((f, s) => { let top = 0, X = 0, Y = 0, n = 0; f.forEach((v, i) => { top = Math.max(top, v); if (v > 60) { X += v * ((i % 160) * 2 - 159); Y += v * (((i / 160) | 0) * 2 - 159); n += v; } }); const at = P.toPx(X / n, Y / n); return [top / 250, at[0] - storm.x - (7 + s) * storm.dx, at[1] - storm.y - (7 + s) * storm.dy]; });
    }, STORM);
    assert(got.length === 12 && got[0][0] > 0.9, 'sure of the next 10 minutes: ' + got[0]);
    [0, 2].forEach((s) => assert(Math.hypot(got[s][1], got[s][2]) < 12 + 6 * s, `+${(s + 1) * 10} min is off by ${got[s].slice(1)} pixels`));
    await ctx.close();
  });

  await check('C STOMPS cannot run: the moved radar picture takes over', async () => {
    for (const broken of [/stomps\.bin/, /stomps\.js\?|stomps-.*wasm/]) {
      const world = makeWorld(); world.storm = true;
      const { page, ctx } = await openPage(browser, 'c.html', { world });
      await ctx.route(broken, (r) => r.abort());
      await page.evaluate(() => scrollTo(0, 1e5)); await page.click('#line button[aria-label^="+60 "]');
      assert((await text(page, '#frame')) === '+60 min · forecast', await text(page, '#frame'));
      let px = 0; for (let i = 0; i < 40 && !px; i++) { await advance(page, world, 200, 50); await page.waitForTimeout(150); px = await drawn(page); }
      assert(px > 1000, 'nothing drawn at +60 min without STOMPS');
      assert(!page.errors.length, page.errors.join('; '));
      await ctx.close();
    }
  });

  await check('C 12 h simulated run on the radar: nothing piles up', async () => {
    const world = makeWorld(); world.storm = true;
    const { page, ctx } = await openPage(browser, 'c.html', { world });
    await page.evaluate(() => scrollTo(0, 1e5)); await page.waitForTimeout(400);
    const count = () => page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, urls: window.__urls.made - window.__urls.revoked }));
    await advance(page, world, 60 * 60e3, 30e3); const m1 = await count();
    await advance(page, world, 11 * 3600e3, 120e3); const m2 = await count();
    assert(m2.urls <= 11 && m2.nodes < m1.nodes * 1.15 + 20, JSON.stringify([m1, m2]));
    assert(!page.errors.length, page.errors.join('; '));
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
