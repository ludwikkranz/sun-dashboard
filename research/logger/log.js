/*
 * Forecast logger. One run saves what every forecast says now, plus what has been measured, to one small .json.gz.
 * Runs hourly on GitHub (.github/workflows/forecast-log.yml). No packages, no keys. Format: README.md.
 *   node research/logger/log.js <output folder>
 * A source that fails is recorded under "errors" and the rest is still saved. Exit code 1 only if nothing worked.
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const decode = require('./png.js');

// The first four have airport weather reports to score against.
const SITES = {
  YSSY: [-33.9465, 151.1731], YSBK: [-33.9244, 150.9883], YSRI: [-33.6006, 150.7808], YSCN: [-34.0403, 150.6872],
  maroubra: [-33.95, 151.257],
};
const MODELS = 'best_match,ecmwf_ifs025,ecmwf_ifs,ecmwf_aifs025_single,gfs_global,icon_global,ukmo_global_deterministic_10km,gem_global,meteofrance_arpege_world,jma_gsm,cma_grapes_global,ncep_aigfs025'.split(',');
const VARS = 'precipitation,temperature_2m,relative_humidity_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m'.split(',');
const HOURS = 36, LEADS = 12, RAIN = 20; // hours of model forecast; 10-minute steps of ours; dBZ that counts as rain
const errors = [];

async function get(url, kind) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'weather-logger/1.0' } });
      if (r.status === 204) return kind === 'json' ? [] : Buffer.alloc(0);
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 120)}`), { status: r.status });
      return kind === 'json' ? await r.json() : Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (k >= 3 || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
      await new Promise((ok) => setTimeout(ok, (e.status === 429 ? 20000 : 3000) * (k + 1)));
    }
  }
}
async function attempt(name, job) {
  try { return await job(); } catch (e) { errors.push(`${name}: ${e.message}${e.cause ? ' ' + (e.cause.code || e.cause.message) : ''}`); return null; }
}

// ------------------------------------------------------------------ measured: airport weather reports
async function metar() {
  const d = await get('https://aviationweather.gov/api/data/metar?ids=YSSY,YSBK,YSRI,YSCN&format=json&hours=3', 'json');
  if (!Array.isArray(d) || !d.length) throw new Error('no reports');
  return d.map((m) => ({ id: m.icaoId, t: m.obsTime, raw: m.rawOb }));
}

// ------------------------------------------------------------------ the global models
async function models() {
  const at = Object.values(SITES), out = {};
  for (const m of MODELS) await attempt('model ' + m, async () => {
    const d = await get(`https://api.open-meteo.com/v1/forecast?latitude=${at.map((s) => s[0])}&longitude=${at.map((s) => s[1])}&hourly=${VARS}&models=${m}&forecast_hours=${HOURS}&wind_speed_unit=kn&timeformat=unixtime`, 'json');
    if (!Array.isArray(d) || d.length !== at.length) throw new Error('unexpected answer');
    const got = { fetched: Math.round(Date.now() / 1000), t0: d[0].hourly.time[0] };
    Object.keys(SITES).forEach((s, i) => { got[s] = VARS.map((v) => d[i].hourly[v] || null); });
    if (!Object.keys(SITES).some((s) => got[s].some((v) => v && v.some((x) => x !== null)))) throw new Error('no values');
    out[m] = got;
  });
  if (!Object.keys(out).length) throw new Error('no model answered');
  return out;
}

// ------------------------------------------------------------------ radar and our own forecast
// Runs the live page's own js/radar.js and js/nowcast.js, so the log holds exactly what the page would have shown.
// Only the browser's picture loading is replaced.
function livePage() {
  const tiles = new Map(); let running = 0; const waiting = [];
  const load = (url) => { // four downloads at a time, each picture once
    if (!tiles.has(url)) tiles.set(url, (async () => {
      if (running >= 4) await new Promise((ok) => waiting.push(ok)); else running++;
      try { return decode(await get(url)); } finally { const n = waiting.shift(); if (n) n(); else running--; }
    })());
    return tiles.get(url);
  };
  global.window = { SD: { config: { beach: { lat: SITES.maroubra[0], lon: SITES.maroubra[1] } } } };
  global.Image = class { set src(u) { load(u).then((p) => { this.png = p; this.onload(); }, (e) => { this.why = e; this.onerror(e); }); } };
  global.document = { createElement: () => { let p; return { getContext: () => ({ drawImage: (i) => { p = i.png; }, getImageData: (x, y, w, h) => { if (p.width !== w || p.height !== h) throw new Error('tile size'); return p; } }) }; } };
  window.SD.nowcast = require('../../js/nowcast.js');
  require('../../js/radar.js');
  return window.SD.radarColours;
}
const S = 512, Z = 7, SCALE = 3;
function pixel([lat, lon]) {
  const r = (lat * Math.PI) / 180, n = S * 2 ** Z;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n), 40075.017 * Math.cos(r) / n];
}
// [dBZ at the site, % of the area within 5 km that is raining, same within 15 km]
async function sample(tile, site) {
  const [px, py, km] = pixel(site), R = Math.ceil(15 / km), got = new Map(), n = [0, 0], wet = [0, 0];
  let here = 0;
  for (let ty = Math.floor((py - R) / S); ty * S <= py + R; ty++) for (let tx = Math.floor((px - R) / S); tx * S <= px + R; tx++) got.set(tx + ',' + ty, await tile(tx, ty));
  for (let y = py - R; y <= py + R; y++) for (let x = px - R; x <= px + R; x++) {
    const d = Math.hypot(x - px, y - py) * km; if (d > 15) continue;
    const tx = Math.floor(x / S), ty = Math.floor(y / S), f = got.get(tx + ',' + ty), v = f ? f[(y - ty * S) * S + x - tx * S] / SCALE : 0;
    if (x === px && y === py) here = v;
    [5, 15].forEach((lim, i) => { if (d <= lim) { n[i]++; if (v >= RAIN) wet[i]++; } });
  }
  return [Math.round(here), ...wet.map((w, i) => Math.round((100 * w) / n[i]))];
}
async function radar() {
  const page = livePage(), d = await get('https://api.rainviewer.com/public/weather-maps.json', 'json'), past = (d.radar && d.radar.past) || [];
  if (!past.length) throw new Error('no radar pictures');
  const bases = past.map((f) => d.host + f.path), out = { generated: d.generated, fetched: Math.round(Date.now() / 1000), measured: {}, ours: {} };
  for (let i = 0; i < past.length; i++) {
    const t = past[i].time;
    await attempt('radar ' + t, async () => {
      const m = {};
      for (const s in SITES) m[s] = await sample((x, y) => page._forecast(bases[i], null, 0, Z, x, y), SITES[s]);
      out.measured[t] = m;
    });
    // Every picture with four earlier ones is a forecast start, so an hourly run leaves no gaps and a late one few.
    // They must be exactly 10 minutes apart: a missing picture would give the wrong speed.
    if (i < 4 || [1, 2, 3, 4].some((k) => past[i - k].time !== t - 600 * k)) continue;
    await attempt('ours ' + t, async () => {
      const motion = await page._motion(bases.slice(i - 4, i + 1)), f = { motion: motion && [+motion.all.x.toFixed(2), +motion.all.y.toFixed(2), +motion.all.score.toFixed(2)] };
      for (const s in SITES) {
        f[s] = [];
        for (let k = 1; k <= LEADS; k++) f[s].push(await sample((x, y) => page._forecast(bases[i], motion, k, Z, x, y), SITES[s]));
      }
      out.ours[t] = f;
    });
  }
  if (!Object.keys(out.measured).length) throw new Error('no radar picture could be read');
  return out;
}

async function main(dir) {
  const started = new Date(), out = { v: 1, started: Math.round(started / 1000), code: process.env.GITHUB_SHA || null, sites: SITES, vars: VARS };
  [out.metar, out.models, out.radar] = await Promise.all([attempt('metar', metar), attempt('models', models), attempt('radar', radar)]);
  out.errors = errors;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, started.toISOString().replace(/[-:]/g, '').slice(0, 13) + 'Z.json.gz'), z = zlib.gzipSync(JSON.stringify(out), { level: 9 });
  if (!out.metar && !out.models && !out.radar) { console.error(errors.join('\n')); process.exit(1); }
  fs.writeFileSync(file, z);
  console.log(`${file}: ${(z.length / 1024).toFixed(1)} KB | reports ${out.metar ? out.metar.length : 0} | models ${out.models ? Object.keys(out.models).length : 0}/${MODELS.length} | pictures ${out.radar ? Object.keys(out.radar.measured).length : 0} | our forecasts ${out.radar ? Object.keys(out.radar.ours).length : 0}`);
  errors.forEach((e) => console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'warning: '}${e.replace(/\s+/g, ' ')}`));
}
if (require.main === module) main(process.argv[2] || 'out').catch((e) => { console.error(e); process.exit(1); });
else module.exports = { sample, pixel, SITES };
