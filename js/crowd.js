/*
 * Beach busyness from the cam stills, 0 (empty) to 10 (as busy as it gets). Runs in the browser; no images leave it.
 *
 * People are often only a few pixels tall, so counting heads doesn't work. Instead we measure how much of the
 * SAND is covered: inside a hand-drawn sand area per cam, a pixel that differs from the typical sand around it
 * counts as covered (people, towels, tents, shadows). The sand area is split into depth bands that count equally,
 * so the distant, crowded end isn't drowned out by the big empty foreground.
 *
 * The 0-10 scale starts from reference values measured on real images and then adapts per cam: the busiest and
 * emptiest days of the past year or so (kept in localStorage) take over once there are two weeks of them.
 */
(function () {
  'use strict';
  const SD = window.SD;
  const W = 640, H = 360, BLOCK = 32;

  // sand: polygon in image fractions. lo/hi: coverage when empty / when packed (starting points, see README).
  const AREAS = {
    maroubra_north: { lo: 0.05, hi: 0.36, sand: [[0, 0.24], [0.1, 0.25], [0.3, 0.38], [0.55, 0.55], [0.99, 0.85], [0.78, 0.86], [0.78, 0.99], [0.62, 0.99], [0.4, 0.8], [0.15, 0.54], [0, 0.4]] },
    maroubra_south: { lo: 0.05, hi: 0.36, sand: [[0.78, 0.225], [0.89, 0.24], [0.89, 0.4], [0.72, 0.52], [0.5, 0.69], [0.17, 0.98], [0, 0.98], [0, 0.66], [0.3, 0.475], [0.6, 0.33]] },
    malabar_beach: { lo: 0.05, hi: 0.42, sand: [[0, 0.61], [0.35, 0.67], [0.99, 0.69], [0.99, 0.9], [0.8, 0.9], [0.8, 0.99], [0, 0.99]] },
    little_bay: { lo: 0.05, hi: 0.36, sand: [[0.27, 0.82], [0.5, 0.84], [0.75, 0.82], [0.95, 0.68], [0.99, 0.7], [0.99, 0.88], [0.78, 0.88], [0.78, 0.99], [0.15, 0.99], [0.12, 0.84]] },
    yarrabay_beach: { lo: 0.05, hi: 0.5, sand: [[0, 0.79], [0.2, 0.84], [0.3, 0.92], [0.6, 0.95], [0.9, 0.94], [0.9, 0.98], [0.42, 0.98], [0.2, 0.97], [0, 0.95]] },
  };

  function inside(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  const masks = {};
  function maskFor(id) {
    if (masks[id]) return masks[id];
    const m = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = inside(AREAS[id].sand, (x + 0.5) / W, (y + 0.5) / H) ? 1 : 0;
    return (masks[id] = m);
  }
  const quantile = (a, q) => a[Math.min(a.length - 1, Math.floor(a.length * q))];

  // rgba: W x H pixels. Returns covered fraction 0..1, or null when the picture can't be judged (dark, fogged lens).
  function coverage(id, rgba, paint) {
    const m = maskFor(id), rows = [];
    let sum = 0, n = 0;
    for (let y = 0; y < H; y++) { let c = 0; for (let x = 0; x < W; x++) if (m[y * W + x]) { const i = (y * W + x) * 4; c++; sum += rgba[i] * 0.3 + rgba[i + 1] * 0.59 + rgba[i + 2] * 0.11; } rows.push(c); n += c; }
    if (sum / n < 55) return null;
    const cov = new Float32Array(H);
    for (let by = 0; by < H; by += BLOCK) for (let bx = 0; bx < W; bx += BLOCK) {
      // typical sand here: an upper-middle quantile of brightness from a window 3 blocks wide (people are mostly darker)
      const L = [], RB = [];
      for (let y = Math.max(0, by - 8); y < Math.min(H, by + BLOCK + 8); y += 2) for (let x = Math.max(0, bx - BLOCK); x < Math.min(W, bx + 2 * BLOCK); x += 2) {
        if (!m[y * W + x]) continue;
        const i = (y * W + x) * 4; L.push(rgba[i] * 0.3 + rgba[i + 1] * 0.59 + rgba[i + 2] * 0.11); RB.push(rgba[i] - rgba[i + 2]);
      }
      if (L.length < 20) continue;
      L.sort((a, b) => a - b); RB.sort((a, b) => a - b);
      const l0 = quantile(L, 0.6), rb0 = quantile(RB, 0.6);
      for (let y = by; y < Math.min(H, by + BLOCK); y++) for (let x = bx; x < Math.min(W, bx + BLOCK); x++) {
        if (!m[y * W + x]) continue;
        const i = (y * W + x) * 4, l = rgba[i] * 0.3 + rgba[i + 1] * 0.59 + rgba[i + 2] * 0.11, rb = rgba[i] - rgba[i + 2];
        if (Math.abs(l - l0) > 0.17 * l0 || Math.abs(rb - rb0) > 0.17 * l0) { cov[y]++; if (paint) paint(i); }
      }
    }
    // four depth bands, weighted equally
    let y = H - 1; while (y && !rows[y]) y--; const bottom = y; y = 0; while (y < H && !rows[y]) y++; const top = y;
    const bands = 4; let total = 0, used = 0;
    for (let b = 0; b < bands; b++) {
      // perspective: bands get thinner towards the horizon
      const f = (k) => Math.round(top + (bottom + 1 - top) * Math.pow(k / bands, 1.6));
      let c = 0, a = 0; for (let r = f(b); r < f(b + 1); r++) { c += cov[r]; a += rows[r]; }
      if (a > 60) { total += c / a; used++; }
    }
    return used ? total / used : null;
  }

  // ---------------------------------------------------------------- 0-10 scale that learns each cam's quiet and busy days
  const KEY = 'sd:v1:crowd', LEARN_DAYS = 14, KEEP_DAYS = 400; // over a year, so winter isn't mistaken for "as busy as it gets"
  let days = {}; // id -> [[dateKey, min, max], ...]
  try { days = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const recent = {}; // id -> last readings { t, v }

  function scale(id) {
    const a = AREAS[id], d = days[id] || [];
    let { lo, hi } = a;
    if (d.length) {
      const maxes = d.map((x) => x[2]).sort((x, y) => x - y), mins = d.map((x) => x[1]).sort((x, y) => x - y);
      const top = quantile(maxes, 0.98);
      hi = Math.max(top, d.length >= LEARN_DAYS ? a.hi * 0.8 : a.hi);
      if (d.length >= LEARN_DAYS) lo = Math.min(0.12, Math.max(0.01, quantile(mins, 0.1)));
    }
    return { lo, hi };
  }
  function toScore(id, v) {
    const { lo, hi } = scale(id);
    return 10 * Math.pow(Math.min(1, Math.max(0, (v - lo) / (hi - lo))), 0.8);
  }
  function record(id, v, now) {
    const r = (recent[id] = (recent[id] || []).filter((x) => now - x.t < 20 * 60e3));
    r.push({ t: now, v });
    if (r.length > 3) r.shift();
    if (v === null || r.length < 3 || r.some((x) => x.v === null)) return; // only steady readings teach the scale
    const m = r.map((x) => x.v).sort((x, y) => x - y)[1], key = SD.localDateKey(now), d = (days[id] = days[id] || []);
    let day = d.find((x) => x[0] === key);
    if (!day) { d.push((day = [key, Infinity, -Infinity])); if (d.length > KEEP_DAYS) d.shift(); }
    if (m >= day[1] && m <= day[2]) return;
    day[1] = Math.min(day[1], m); day[2] = Math.max(day[2], m);
    try { localStorage.setItem(KEY, JSON.stringify(days)); } catch (e) {}
  }
  let canvas = null;
  // Called with each new picture. Tells the page through SD.crowd.onChange.
  function read(id, img) {
    if (!AREAS[id]) return;
    if (!canvas) { canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; }
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    record(id, coverage(id, g.getImageData(0, 0, W, H).data), Date.now());
    if (SD.crowd.onChange) SD.crowd.onChange(id);
  }
  // { score 0-10 } | { score: null, why } for one cam, or the average of several.
  function busy(ids) {
    const out = [], now = Date.now(); let dark = false;
    [].concat(ids).forEach((id) => {
      const r = (recent[id] || []).filter((x) => now - x.t < 20 * 60e3);
      if (!r.length) return;
      if (r[r.length - 1].v === null) { dark = true; return; }
      const v = r.map((x) => x.v).filter((x) => x !== null).sort((x, y) => x - y);
      out.push(toScore(id, v[Math.floor(v.length / 2)]));
    });
    if (out.length) return { score: out.reduce((a, b) => a + b, 0) / out.length };
    return { score: null, why: dark ? 'too dark to tell' : 'waiting for a picture' };
  }
  SD.crowd = { W, H, AREAS, coverage, read, busy, scale, toScore, _days: () => days };
})();
