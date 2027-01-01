/*
 * Radar section: the last hour of measured radar, then two hours of forecast, labelled relative to now
 * (-30 min, Now, +30 min). The forecast is STOMPS, a chance of rain (js/stomps.js). If that can't run, the newest picture
 * is carried along the motion measured on the previous ones instead (js/nowcast.js). Tiles and animation only run while the section is on screen.
 */
(function () {
  'use strict';
  const SD = window.SD;
  const AHEAD = 120, STEP = 10; // minutes
  const rel = (m) => (m === 0 ? 'Now' : (m < 0 ? '−' : '+') + Math.abs(m));

  // The Bureau of Meteorology's radar colours: [rain rate in mm/h from, colour]
  const BOM = [[0.2, 0xf5f5ff], [0.5, 0xb4b4ff], [1.5, 0x7878ff], [2.5, 0x1414ff], [4, 0x00d8c3], [6, 0x009690], [10, 0x006666], [15, 0xffff00],
    [20, 0xffc800], [35, 0xff9600], [50, 0xff6400], [80, 0xff0000], [120, 0xc80000], [200, 0x780000], [360, 0x280000]];
  // RainViewer's free tiles come in one colour scheme only. This is its published table for 15..65 dBZ,
  // used to turn each pixel back into a rain rate (Marshall-Palmer: Z = 200 R^1.6) and then into the BOM colour.
  const RV = '88ddee,6cd1eb,51c5e8,36bae5,1baee2,00a3e0,009ad5,0091ca,0088bf,007fb4,0077aa,0070a3,00699c,006295,005b8e,005588,005180,004e78,004a70,004768,ffee00,ffe000,ffd200,ffc500,ffb700,ffaa00,ff9f00,ff9500,ff8b00,ff8100,ff4400,f23600,e62800,d91b00,cd0d00,c10000,a80000,8f0000,760000,5d0000,ffaaff,ff9fff,ff95ff,ff8bff,ff81ff,ff77ff,ff6cff,ff62ff,ff58ff,ff4eff,ffffff'.split(',');
  const rate = (dbz) => Math.pow(Math.pow(10, dbz / 10) / 200, 1 / 1.6);
  const RATE_DBZ = BOM.map(([mm]) => 10 * Math.log10(200 * Math.pow(mm, 1.6)));
  const lookup = new Map();
  RV.forEach((hex, i) => { const k = parseInt(hex, 16); if (!lookup.has(k)) lookup.set(k, 15 + i); });
  // One RainViewer pixel -> dBZ (0 = nothing).
  function toDbz(r, g, b, a) {
    if (a < 255) return Math.max(0, (a - 20) / 7.1 - 10); // the faintest echoes are drawn by transparency, up to 14 dBZ
    const k = (r << 16) | (g << 8) | b;
    if (!lookup.has(k)) { // not in the table (shouldn't happen): use the closest colour
      let best = 0, bd = Infinity;
      RV.forEach((hex, i) => { const v = parseInt(hex, 16), d = ((v >> 16) - r) ** 2 + (((v >> 8) & 255) - g) ** 2 + ((v & 255) - b) ** 2; if (d < bd) { bd = d; best = i; } });
      if (lookup.size > 2000) return 15 + best;
      lookup.set(k, 15 + best);
    }
    return lookup.get(k);
  }
  function dbzColour(dbz) { let c = -1; for (let i = 0; i < 15 && dbz >= RATE_DBZ[i]; i++) c = BOM[i][1]; return c; }
  const toBom = (r, g, b, a) => dbzColour(toDbz(r, g, b, a));

  // The free tiles stop at zoom 7. Stretching the coloured picture looks blocky, so each tile is decoded to rain
  // intensity, and drawn at the screen's own resolution along a smooth curve through the pixels, then coloured.
  const S = 512, SCALE = 3, FINE = 4;
  // Intensity (in 1/(SCALE*FINE) dBZ) -> RGBA. Neighbouring colours melt into each other over 1.6 dBZ, so edges aren't jagged.
  const colours = (() => {
    const px = new Uint8ClampedArray(256 * FINE * 4), soft = 0.8;
    for (let i = 0; i < 256 * FINE; i++) {
      const dbz = i / (SCALE * FINE);
      let c = [245, 245, 255, 0];
      BOM.forEach(([, hex], k) => {
        const t = Math.min(1, Math.max(0, (dbz - RATE_DBZ[k] + soft) / (2 * soft))), w = t * t * (3 - 2 * t), to = [hex >> 16, (hex >> 8) & 255, hex & 255, 255];
        c = c.map((v, q) => v + (to[q] - v) * w);
      });
      px.set(c, i * 4);
    }
    return new Uint32Array(px.buffer);
  })();
  const fields = new Map(); // key -> Promise of S x S intensities (null = dry); the most recent 140 are kept
  function cached(key, make) {
    if (fields.has(key)) { const f = fields.get(key); fields.delete(key); fields.set(key, f); return f; }
    const f = make();
    fields.set(key, f);
    f.catch(() => fields.delete(key));
    if (fields.size > 140) fields.delete(fields.keys().next().value);
    return f;
  }
  const field = (base, z, x, y) => cached(`${base}/${z}/${x}/${y}`, () => new Promise((ok, fail) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => fail(new Error('radar tile'));
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = S;
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, S, S);
          const d = g.getImageData(0, 0, S, S).data, a = new Uint8Array(S * S);
          let any = false;
          for (let i = 0; i < a.length; i++) if (d[i * 4 + 3]) { a[i] = Math.min(255, toDbz(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]) * SCALE); any = true; }
          ok(any ? a : null);
        } catch (e) { fail(e); }
      };
      img.src = `${base}/512/${z}/${x}/${y}/2/1_0.png`;
    }));

  // A w x h rectangle of intensities starting at world pixel (x0, y0) of zoom z, joined from whichever tiles it touches.
  async function patch(get, z, x0, y0, w, h) {
    const jobs = [];
    for (let ty = Math.floor(y0 / S); ty * S < y0 + h; ty++) for (let tx = Math.floor(x0 / S); tx * S < x0 + w; tx++) jobs.push(get(z, tx, ty).then((f) => [f, tx * S - x0, ty * S - y0]));
    const got = (await Promise.all(jobs)).filter(([f]) => f);
    if (!got.length) return null;
    const out = new Uint8Array(w * h);
    got.forEach(([f, dx, dy]) => {
      const a = Math.max(0, dx), b = Math.min(w, dx + S);
      for (let y = Math.max(0, dy); y < Math.min(h, dy + S); y++) out.set(f.subarray((y - dy) * S + a - dx, (y - dy) * S + b - dx), y * w + a);
    });
    return out;
  }

  // The newest picture carried forward "steps" radar intervals along the measured motion, as one tile.
  const forecastField = (last, motion, steps, z, tx, ty) => cached(`${last}+${steps}/${z}/${tx}/${ty}`, async () => {
    const m = await motion, k = Math.pow(2, 7 - z) / COARSE, G = 32, N = S / G + 1, from = new Float32Array(N * N * 2);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { // where the rain comes from, worked out every 32 pixels
      const X = tx * S + i * G, Y = ty * S + j * G, o = m ? SD.nowcast.origin(m, X * k - AREA.x, Y * k - AREA.y, steps) : null;
      const x = o ? (o[0] + AREA.x) / k : X, y = o ? (o[1] + AREA.y) / k : Y;
      from[(j * N + i) * 2] = x; from[(j * N + i) * 2 + 1] = y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    x0 = Math.floor(x0); y0 = Math.floor(y0);
    const w = Math.ceil(x1) - x0 + 2, h = Math.ceil(y1) - y0 + 2, p = await patch((...a) => field(last, ...a), z, x0, y0, w, h);
    if (!p) return null;
    const out = new Uint8Array(S * S);
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) for (let y = 0; y < G; y++) {
      const a = (j * N + i) * 2, b = a + N * 2, fy = y / G, at = (q) => from[a + q] * (1 - fy) + from[b + q] * fy;
      let u = at(0) - x0, v = at(1) - y0; const du = (at(2) - x0 - u) / G, dv = (at(3) - y0 - v) / G;
      for (let x = 0, o = (j * G + y) * S + i * G; x < G; x++, o++, u += du, v += dv) {
        const c = u | 0, r = v | 0, fx = u - c, fv = v - r, q = r * w + c;
        out[o] = (p[q] * (1 - fx) + p[q + 1] * fx) * (1 - fv) + (p[q + w] * (1 - fx) + p[q + w + 1] * fx) * fv + 0.5;
      }
    }
    return out;
  });

  // Motion is measured on 3 x 3 zoom-7 tiles around the beach, shrunk to about 2 km a pixel.
  const COARSE = 4, C = S / COARSE, B = SD.config.beach, rad = (B.lat * Math.PI) / 180;
  const mid = [((B.lon + 180) / 360) * 128, ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 128].map((v) => Math.floor(v) - 1);
  const AREA = { x: mid[0] * C, y: mid[1] * C };
  const shrunk = new Map(); // radar picture -> Promise of its small version
  function shrink(base) {
    if (!shrunk.has(base)) {
      const job = patch((...a) => field(base, ...a), 7, mid[0] * S, mid[1] * S, 3 * S, 3 * S).then((p) => {
        const n = 3 * C, out = new Uint8Array(n * n);
        if (p) for (let i = 0; i < p.length; i++) if (p[i] >= 8 * SCALE) { const x = i % (3 * S), y = (i / (3 * S)) | 0, k = ((y / COARSE) | 0) * n + ((x / COARSE) | 0); if (p[i] > out[k]) out[k] = p[i]; }
        return out;
      });
      shrunk.set(base, job); job.catch(() => shrunk.delete(base));
      if (shrunk.size > 14) shrunk.delete(shrunk.keys().next().value);
    }
    return shrunk.get(base);
  }
  const motionOf = async (bases) => { const f = []; for (const b of bases.slice(-5)) f.push(await shrink(b)); return SD.nowcast.motion(f, 3 * C); };

  // Draw n x n screen pixels from patch p (w wide, 2 spare pixels all round); each screen pixel is k patch pixels.
  // Cubic B-spline, across then down.
  function draw(c, p, w, k, ox, oy) {
    const n = c.width, h = p.length / w, g = c.getContext('2d'), im = g.createImageData(n, n), px = new Uint32Array(im.data.buffer), rows = new Float32Array(h * n);
    const taps = (o) => Array.from({ length: n }, (_, i) => { const u = o + (i + 0.5) * k - 0.5, j = Math.floor(u), t = u - j; return [j - 1, (1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6]; });
    taps(ox).forEach(([j, a, b, d, e], x) => { for (let y = 0, q = j; y < h; y++, q += w) rows[y * n + x] = p[q] * a + p[q + 1] * b + p[q + 2] * d + p[q + 3] * e; });
    taps(oy).forEach(([j, a, b, d, e], y) => { for (let x = 0, q = j * n, o = y * n; x < n; x++, q++, o++) px[o] = colours[((rows[q] * a + rows[q + n] * b + rows[q + 2 * n] * d + rows[q + 3 * n] * e) * FINE) | 0]; });
    g.putImageData(im, 0, 0);
  }
  // One tile at a time with a breather in between, so an old phone stays responsive; the frame on screen goes first.
  const jobs = []; let busy = false;
  const queue = (rank, work) => new Promise((ok, fail) => { jobs.push({ rank, work, ok, fail }); if (!busy) { busy = true; setTimeout(next, 0); } });
  function next() {
    if (!jobs.length) { busy = false; return; }
    let b = 0, low = Infinity;
    jobs.forEach((j, i) => { const v = j.rank(); if (v < low) { low = v; b = i; } });
    const [j] = jobs.splice(b, 1);
    try { j.ok(j.work()); } catch (e) { j.fail(e); }
    setTimeout(next, 0);
  }
  const radarLayer = (get, rank) => {
    const l = L.gridLayer({ maxZoom: 12, opacity: 0, zIndex: 5, className: 'rainlayer' });
    l.createTile = (p, done) => {
      const c = document.createElement('canvas'), z = Math.min(7, p.z), k = S / (1 << (p.z - z)), x = p.x * k, y = p.y * k, x0 = Math.floor(x) - 3, y0 = Math.floor(y) - 3, w = Math.ceil(k) + 7;
      c.width = c.height = 1;
      patch(get, z, x0, y0, w, w).then((f) => f && queue(rank, () => {
        if (!c.isConnected) return; // zoomed or replaced meanwhile
        c.width = c.height = 256 * Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)));
        draw(c, f, w, k / c.width, x - x0, y - y0);
      })).then(() => done(null, c), (e) => done(e, c));
      return c;
    };
    return l;
  };

  // ---------------------------------------------------------------- STOMPS: the chance of rain, in blue
  const CHANCE_KM = 140; // checked against the radar out to this far from the beach
  const BLUE = [[0.05, 0xcde2fb, 0], [0.12, 0xb7d3f6, 190], [0.3, 0x86b6ef, 215], [0.5, 0x3987e5, 225], [0.7, 0x1c5cab, 235], [1, 0x0a2547, 240]]; // chance, colour, opacity
  const blues = (() => {
    const px = new Uint8ClampedArray(251 * 4);
    for (let i = 0; i < 251; i++) {
      const p = i / 250, k = BLUE.findIndex((b) => b[0] >= p); if (k < 1) continue;
      const a = BLUE[k - 1], b = BLUE[k], t = (p - a[0]) / (b[0] - a[0]), m = (v) => ((a[1] >> v) & 255) * (1 - t) + ((b[1] >> v) & 255) * t;
      px.set([m(16), m(8), m(0), a[2] * (1 - t) + b[2] * t], i * 4);
    }
    return new Uint32Array(px.buffer);
  })();
  const chanceColour = (p) => { const v = new Uint8Array(blues.buffer, Math.round(p * 250) * 4, 3); return `rgb(${v[0]},${v[1]},${v[2]})`; };
  // The chance of rain over the next two hours from these radar pictures: 12 fields, 10 minutes apart.
  async function stomps(host, frames) {
    const last = frames[frames.length - 1].time, W = 3 * S;
    const pics = await Promise.all([0, 10, 30, 50].map((m) => {
      const f = frames.find((q) => Math.abs(last - m * 60 - q.time) <= 120);
      if (!f) throw new Error(`no radar picture from ${m} min before the newest`);
      return patch((...a) => field(host + f.path, ...a), 7, mid[0] * S, mid[1] * S, W, W).then((p) => p || new Uint8Array(W * W));
    }));
    const m = (await motionOf(frames.map((f) => host + f.path))) || { u: new Array(25).fill(0), v: new Array(25).fill(0), n: 3 * C }; // hardly any rain to measure: take it as standing still
    return SD.stomps.run({ lat: B.lat, lon: B.lon, time: last, pics, x0: mid[0] * S, y0: mid[1] * S, w: W, motion: { u: m.u, v: m.v, n: m.n }, mx: AREA.x, my: AREA.y, coarse: COARSE });
  }
  // Draw one map tile of a chance field (160 x 160 squares of 2 km around the beach), smoothly, with nothing outside the circle.
  function drawChance(c, f, p) {
    const n = c.width, F = SD.stomps.N, g = c.getContext('2d'), im = g.createImageData(n, n), px = new Uint32Array(im.data.buffer), row = new Float32Array(F), world = S * 128, k = world / (1 << p.z) / n, at = SD.stomps.places(B.lat, B.lon);
    const taps = (u) => { const j = Math.floor(u), t = u - j; return [j - 1, (1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6]; };
    for (let y = 0; y < n; y++) {
      const Y = (p.y * n + y + 0.5) * k, a = at.toKm(p.x * n * k, Y), b = at.toKm((p.x + 1) * n * k, Y), km = a[1], half = CHANCE_KM * CHANCE_KM - km * km;
      if (half <= 0) continue;
      const [j, w0, w1, w2, w3] = taps((km + F - 1) / 2), q = j * F, dx = (b[0] - a[0]) / n, r = Math.sqrt(half);
      for (let i = 0; i < F; i++) row[i] = f[q + i] * w0 + f[q + F + i] * w1 + f[q + 2 * F + i] * w2 + f[q + 3 * F + i] * w3;
      const from = Math.max(0, Math.ceil((-r - a[0]) / dx - 0.5)), to = Math.min(n, Math.floor((r - a[0]) / dx + 0.5));
      for (let x = from; x < to; x++) { const u = (a[0] + (x + 0.5) * dx + F - 1) / 2, i = u | 0, t = u - i, s = 1 - t; px[y * n + x] = blues[(row[i - 1] * s * s * s + row[i] * (3 * t * t * t - 6 * t * t + 4) + row[i + 1] * (3 * t * t + 3 * t + 1 - 3 * t * t * t) + row[i + 2] * t * t * t) / 6 + 0.5 | 0]; }
    }
    g.putImageData(im, 0, 0);
  }
  const chanceLayer = (f, rank) => {
    const l = L.gridLayer({ maxZoom: 12, opacity: 0, zIndex: 5, className: 'rainlayer' });
    l.createTile = (p, done) => {
      const c = document.createElement('canvas'); c.width = c.height = 1;
      queue(rank, () => { if (!c.isConnected) return; c.width = c.height = 256 * Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1))); drawChance(c, f, p); }).then(() => done(null, c), (e) => done(e, c));
      return c;
    };
    return l;
  };

  SD.radarColours = { BOM, toBom, _fields: fields, _shrink: shrink, _motion: motionOf, _forecast: forecastField, _stomps: stomps, chance: chanceColour };
  SD.radarView = function ({ map: el, label, line, play }) {
    if (!window.L) { el.innerHTML = '<div class="radar-missing">Radar map library failed to load</div>'; return { show() {}, hide() {}, zoom() {} }; }
    const c = SD.config.beach;
    const map = L.map(el, { zoomControl: false, fadeAnimation: false, zoomAnimation: false, keyboard: false, scrollWheelZoom: false, // leave the wheel and one-finger drags to page scrolling
      dragging: !L.Browser.mobile, minZoom: 6, maxZoom: 11 }).setView([c.lat, c.lon], 8);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 12, detectRetina: true, attribution: 'Tiles © Esri · Radar © RainViewer' }).addTo(map);
    L.circleMarker([c.lat, c.lon], { radius: 7, weight: 3, color: '#fff', fillColor: '#111', fillOpacity: 1 }).addTo(map);
    const ring = L.circle([c.lat, c.lon], { radius: CHANCE_KM * 1000, fill: false, color: '#333', weight: 1.5, opacity: 0.6, dashArray: '4 6', interactive: false });
    const layers = new Map(); // key -> layer
    let chance = null, asked = null; // { base, fields } from STOMPS (fields: null = it failed, use the moved picture), and the picture it is working on
    let frames = [], pos = 0, hold = 0, timer = null, visible = false, playing = true;

    // How many steps until this frame is shown.
    const rank = (key) => () => { const i = frames.findIndex((f) => f.key === key); return i < 0 ? 99 : (i - pos + frames.length) % frames.length; };

    // Ask STOMPS about the newest picture. Until the answer is in, the map keeps what it had.
    function build() {
      const r = SD.state.radar && SD.state.radar.data;
      if (!r || !r.frames.length) return lay([]);
      const base = r.host + r.frames[r.frames.length - 1].path;
      if (chance && chance.base === base) return lay(r.frames, r.host, base);
      if (!frames.length) lay(r.frames, r.host, null);
      if (asked === base) return;
      asked = base;
      const limit = new Promise((_, no) => setTimeout(() => no(new Error('took over 2 minutes')), 120e3)); // a phone with a bad connection shouldn't be left with an old map
      Promise.race([stomps(r.host, r.frames), limit]).catch((e) => { console.warn('STOMPS, using the moved radar picture instead:', e && e.message || e); return null; }).then((fields) => {
        if (asked !== base) return; // a newer picture came in meanwhile
        asked = null; chance = { base, fields };
        if (visible) build();
      });
    }
    // Put the pictures, and the forecast made from "base", on the map. base null: the forecast is still being worked out.
    function lay(past, host, base) {
      const next = [];
      if (past.length) {
        const last = past[past.length - 1].time;
        // The newest radar picture is "now" (normally 5-15 min old). If the radar has stalled, say how old it really is.
        const late = Date.now() - last * 1000 > 25 * 60e3 ? Math.round((Date.now() - last * 1000) / 600e3) * 10 : 0;
        past.forEach((f) => next.push({ key: f.path, min: Math.round((f.time - last) / 600) * 10 - late, make: () => radarLayer((...a) => field(host + f.path, ...a), rank(f.path)) }));
        if (base && chance.fields) chance.fields.forEach((f, i) => { const m = (i + 1) * STEP, key = base + '~' + m; if (m > late) next.push({ key, min: m - late, forecast: true, chance: true, make: () => chanceLayer(f, rank(key)) }); });
        else if (base) {
          let motion = null; // measured once per new picture; if that fails, the rain is shown staying put
          const moving = () => motion || (motion = motionOf(past.map((f) => host + f.path)).catch((e) => { console.warn('rain motion', e); return null; }));
          for (let m = STEP + late; m <= Math.min(AHEAD + late, 180); m += STEP) next.push({ key: base + '+' + m, min: m - late, forecast: true, make: () => { const go = moving(); return radarLayer((...a) => forecastField(base, go, m / 10, ...a), rank(base + '+' + m)); } });
        }
      }
      const keep = new Set(next.map((f) => f.key)), was = frames[pos] && frames[pos].min;
      for (const [k, l] of layers) if (!keep.has(k)) { map.removeLayer(l); layers.delete(k); }
      next.forEach((f) => { if (!layers.has(f.key)) { const l = f.make(); l.addTo(map); layers.set(f.key, l); } });
      frames = next;
      line.innerHTML = frames.map((f, i) => `<button data-i="${i}" class="${f.forecast ? 'fc' : ''} ${f.min % 30 ? 'minor' : ''}" aria-label="${rel(f.min)} minutes">${f.min % 30 ? '' : rel(f.min)}</button>`).join('') + (past.length && !base ? Array.from({ length: AHEAD / STEP }, (_, i) => `<button disabled class="fc wait ${(i + 1) % 3 ? 'minor' : ''}">${(i + 1) % 3 ? '' : rel((i + 1) * STEP)}</button>`).join('') : '');
      const same = frames.findIndex((f) => f.min === was);
      display(same >= 0 ? same : Math.max(0, frames.findIndex((f) => f.min === 0)));
    }
    function display(i) {
      if (!frames.length) { label.textContent = 'Waiting for radar'; return; }
      pos = (i + frames.length) % frames.length;
      frames.forEach((f, k) => layers.get(f.key).setOpacity(k === pos ? (f.chance ? 1 : f.forecast ? 0.8 - 0.3 * (f.min / AHEAD) : 0.8) : 0));
      const f = frames[pos];
      label.textContent = rel(f.min) + (f.min ? ' min' : '') + (f.chance ? ' · chance of rain' : f.forecast ? ' · forecast' : '');
      if (f.chance) ring.addTo(map); else ring.remove();
      el.parentNode.classList.toggle('chance', !!f.chance);
      [...line.children].forEach((b, k) => b.classList.toggle('on', k === pos));
    }
    function step() {
      if (!playing) return;
      if (pos === frames.length - 1 && hold++ < 3) return; // hold the last frame, then start again
      hold = 0;
      display(pos + 1);
    }
    let resume = 0;
    function setPlaying(p) {
      playing = p; hold = 0;
      play.classList.toggle('playing', p); play.setAttribute('aria-label', p ? 'Pause' : 'Play');
      clearTimeout(resume); if (!p) resume = setTimeout(() => setPlaying(true), 5 * 60e3); // nobody will press play on a kitchen wall
    }
    play.addEventListener('click', () => setPlaying(!playing));
    line.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setPlaying(false); display(+b.dataset.i); } });
    setPlaying(true);
    SD.on('radar', () => visible && build());
    window.addEventListener('resize', () => map.invalidateSize());

    return {
      map,
      show() {
        if (visible) return;
        visible = true;
        map.invalidateSize();
        build();
        clearInterval(timer); timer = setInterval(step, 500);
      },
      hide() { visible = false; clearInterval(timer); },
      zoom(d) { map.setZoom(map.getZoom() + d); },
      frames: () => frames.map((f) => f.min),
      method: () => (chance ? (chance.fields ? 'stomps' : 'moved') : null),
    };
  };
})();
