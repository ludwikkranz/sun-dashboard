/*
 * STOMPS: our own rain forecast. Two small neural nets look at the radar pictures of the last 50 minutes and give the
 * chance of rain (0.6 mm an hour or more) 10 to 120 minutes ahead. How it was trained and scored: research/rain/bench/README.md.
 * This file runs in two places: on the page it starts a worker and hands it work (SD.stomps.run); in the worker it does the sums.
 * Distances are in km on a flat 320 x 320 km grid around the middle point; the nets work on 2 km squares.
 */
(function (root) {
  'use strict';
  const N = 160, NODES = 20, STEPS = 12, DRY = -10, R = 6371, RAD = Math.PI / 180;
  const VERSION = 1; // raise this when the .wasm or .bin files change: browsers keep them without asking again, and the forecast log files scores under it
  const worker = typeof importScripts === 'function', node = typeof module !== 'undefined';
  const nowcast = node ? require('./nowcast.js') : null;

  // ---------------------------------------------------------------- places: km east/south of the middle <-> pixels of the zoom-7 world
  const WORLD = 512 * 128;
  function places(lat0, lon0) {
    return {
      toPx(x, y) { const la = lat0 - y / R / RAD, lo = lon0 + x / (R * Math.cos(la * RAD)) / RAD; return [(lo + 180) / 360 * WORLD, (1 - Math.asinh(Math.tan(la * RAD)) / Math.PI) / 2 * WORLD]; },
      toKm(X, Y) { const la = Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / WORLD))) / RAD, lo = X / WORLD * 360 - 180; return [(lo - lon0) * RAD * R * Math.cos(la * RAD), (lat0 - la) * RAD * R]; },
    };
  }

  // job: { lat, lon, time (s), pics: [newest, 10, 30, 50 min old] as bytes of 3 x dBZ, x0, y0, w (their place in the zoom-7 world), motion: { u, v }, mx, my, coarse }
  function inputs(job, origin) {
    const P = places(job.lat, job.lon), M = N * N, w = job.w, h = job.pics[0].length / w, km = (i) => (i + 0.5) * 2 - N;
    // where the rain now at (x, y) was "steps" pictures ago, in km
    const from = (x, y, steps) => { const [X, Y] = P.toPx(x, y), o = origin(job.motion, X / job.coarse - job.mx, Y / job.coarse - job.my, steps); return P.toKm((o[0] + job.mx) * job.coarse, (o[1] + job.my) * job.coarse); };
    const at = []; // the four 1 km points of each square, in picture pixels
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (let q = 0; q < 4; q++) { const [X, Y] = P.toPx(km(i) - 0.5 + (q & 1), km(j) - 0.5 + (q >> 1)); at.push(X - job.x0 - 0.5, Y - job.y0 - 0.5); }
    const Q = job.pics.map((p) => { // mean dBZ of each square
      const o = new Float32Array(M);
      for (let k = 0, a = 0; k < M; k++) {
        let s = 0;
        for (let q = 0; q < 4; q++, a += 2) { const x = Math.max(0, Math.min(w - 1.001, at[a])), y = Math.max(0, Math.min(h - 1.001, at[a + 1])), c = x | 0, r = y | 0, f = x - c, g = y - r, b = r * w + c, v = ((p[b] * (1 - f) + p[b + 1] * f) * (1 - g) + (p[b + w] * (1 - f) + p[b + w + 1] * f) * g) / 3; s += v > 0.1 ? v : DRY; }
        o[k] = s / 4;
      }
      return o;
    });
    const x = new Float32Array(12 * M), put = (c, f) => { for (let k = 0; k < M; k++) x[c * M + k] = f(k); }, squash = (d) => Math.max(0, Math.min(60, d)) / 30;
    put(0, (k) => squash(Q[0][k])); put(4, (k) => +(Q[0][k] >= 20)); put(5, (k) => +(Q[0][k] >= 35));
    [1, 3, 5].forEach((steps, n) => { // older pictures, carried to where that rain is now
      const q = Q[n + 1];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const [a, b] = from(km(i), km(j), steps), u = (a + N - 1) / 2, v = (b + N - 1) / 2, k = j * N + i;
        if (u < 0 || v < 0 || u > N - 1 || v > N - 1) { x[(n + 1) * M + k] = squash(DRY); continue; }
        const c = Math.min(N - 2, u | 0), r = Math.min(N - 2, v | 0), f = u - c, g = v - r, p = r * N + c;
        x[(n + 1) * M + k] = squash((q[p] * (1 - f) + q[p + 1] * f) * (1 - g) + (q[p + N] * (1 - f) + q[p + N + 1] * f) * g);
      }
    });
    // motion in km a minute, and where each coarse point's air comes from at every step
    const V = [new Float32Array(400), new Float32Array(400)], back = Array.from({ length: STEPS }, () => [new Float32Array(400), new Float32Array(400)]);
    for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) {
      const a = i * 16 - 152, b = j * 16 - 152, k = j * NODES + i, o = from(a, b, 1); V[0][k] = (a - o[0]) / 10; V[1][k] = (b - o[1]) / 10;
      for (let s = 0; s < STEPS; s++) { const q = from(a, b, s + 1); back[s][0][k] = q[0]; back[s][1][k] = q[1]; }
    }
    const V0 = spread(V[0]), V1 = spread(V[1]); put(6, (k) => V0[k]); put(7, (k) => V1[k]);
    const d = new Date(job.time * 1000), H = 2 * Math.PI * (d.getUTCHours() + d.getUTCMinutes() / 60) / 24, S = 2 * Math.PI * ((d.getUTCMonth() + 1) * 30.4 + d.getUTCDate()) / 365;
    [Math.sin(H), Math.cos(H), Math.sin(S), Math.cos(S)].forEach((v, n) => put(8 + n, () => v));
    return { x, back };
  }
  function spread(a) { // 20 x 20 -> 160 x 160, straight lines in between
    const o = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = Math.max(0, Math.min(NODES - 1, (i + 0.5) / 8 - 0.5)), v = Math.max(0, Math.min(NODES - 1, (j + 0.5) / 8 - 0.5)), c = Math.min(NODES - 2, u | 0), r = Math.min(NODES - 2, v | 0), f = u - c, g = v - r, p = r * NODES + c; o[j * N + i] = (a[p] * (1 - f) + a[p + 1] * f) * (1 - g) + (a[p + NODES] * (1 - f) + a[p + NODES + 1] * f) * g; }
    return o;
  }
  // The nets answer in a frame that moves with the rain: put each step back on the ground, as a chance from 0 to 250.
  function settle(y, back) {
    return back.map(([bx, by], s) => {
      const X = spread(bx), Y = spread(by), o = new Uint8Array(N * N), m = s * N * N;
      for (let k = 0; k < o.length; k++) {
        const u = Math.max(0, Math.min(N - 1, (X[k] + N - 1) / 2)), v = Math.max(0, Math.min(N - 1, (Y[k] + N - 1) / 2)), c = Math.min(N - 2, u | 0), r = Math.min(N - 2, v | 0), f = u - c, g = v - r, p = m + r * N + c;
        o[k] = Math.round(250 / (1 + Math.exp(-((y[p] * (1 - f) + y[p + 1] * f) * (1 - g) + (y[p + N] * (1 - f) + y[p + N + 1] * f) * g))));
      }
      return o;
    });
  }

  // ---------------------------------------------------------------- the nets (tools/stomps: net.c, export.py)
  const BLOCKS = [[12, 32], [32, 64], [64, 96], [96, 128], [128, 128], [256, 128], [224, 96], [160, 64], [96, 32]];
  function unpack(buf) { // stomps.bin -> one Float32Array of weights per net
    const nets = []; let at = 0;
    while (at < buf.byteLength) {
      const out = []; let size = 0;
      const plain = (n) => { out.push(new Float32Array(buf, at, n)); at += 4 * n; size += n; };
      const small = (ci, co) => { const scale = new Float32Array(buf, at, co), q = new Int8Array(buf, at + 4 * co, ci * co * 9), f = new Float32Array(q.length), m = ci * 9; for (let i = 0; i < f.length; i++) f[i] = q[i] * scale[(i / m) | 0]; at += 4 * co + ((q.length + 3) & ~3); out.push(f); size += f.length; };
      BLOCKS.forEach(([ci, co]) => [[ci, co], [co, co]].forEach(([a, b]) => { small(a, b); plain(b); plain(b); plain(b); }));
      plain(24 * 32); plain(24);
      const w = new Float32Array(size); let p = 0; out.forEach((a) => { w.set(a, p); p += a.length; }); nets.push(w);
    }
    if (at !== buf.byteLength) throw new Error('STOMPS weights file is damaged');
    return nets;
  }
  // Does this browser have the fast (SIMD) instructions? Asked with the smallest module that uses them.
  const fast = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  async function engine(read) {
    const [code, weights] = await Promise.all([read(fast() ? 'stomps-simd.wasm' : 'stomps-plain.wasm'), read('stomps.bin')]);
    const nets = unpack(weights), e = (await WebAssembly.instantiate(code)).instance.exports, view = (p, n) => new Float32Array(e.memory.buffer, p, n);
    return (job, origin) => {
      const { x, back } = inputs(job, origin), sum = new Float32Array(STEPS * N * N);
      nets.forEach((w) => { view(e.weights(), w.length).set(w); view(e.input(), x.length).set(x); e.run(); const y = view(e.output(), sum.length); for (let i = 0; i < sum.length; i++) sum[i] += y[i] / nets.length; });
      if (!Number.isFinite(sum.reduce((a, b) => a + b, 0))) throw new Error('STOMPS gave no numbers');
      return settle(sum, back);
    };
  }
  const moving = (nc) => { const cache = new Map(); return (m, x, y, steps) => { if (!cache.has(m)) cache.set(m, nc.revive(m)); return nc.origin(cache.get(m), x, y, steps); }; };

  if (worker) {
    importScripts('nowcast.js');
    const go = engine(async (f) => { const r = await fetch(f + '?v=' + VERSION, { cache: 'force-cache' }); if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); });
    go.catch(() => {});
    root.onmessage = async ({ data }) => { try { const t = performance.now(), out = (await go)(data, moving(root.SD.nowcast)); root.postMessage({ out, ms: Math.round(performance.now() - t) }, out.map((a) => a.buffer)); } catch (e) { root.postMessage({ error: String(e && e.message || e) }); } };
  } else if (node) module.exports = { VERSION, engine, inputs, places, run: null, moving: () => moving(nowcast), N };
  else {
    const here = document.currentScript ? document.currentScript.src : 'js/stomps.js';
    // One worker per forecast: it is closed afterwards, which gives the phone its memory back and leaves nothing to get stuck.
    const run = (job, patience = 90e3) => new Promise((ok, fail) => {
      const w = new Worker(here), end = (f, v) => { clearTimeout(t); w.terminate(); f(v); }, t = setTimeout(() => end(fail, new Error('STOMPS took too long')), patience);
      w.onmessage = ({ data }) => (data.error ? end(fail, new Error(data.error)) : (SD.stomps.ms = data.ms, end(ok, data.out)));
      w.onerror = (e) => { e.preventDefault && e.preventDefault(); end(fail, new Error('STOMPS worker: ' + (e.message || 'did not start'))); };
      w.postMessage(job);
    });
    const SD = (root.SD = root.SD || {}); SD.stomps = { run, places, N, ms: null };
  }
})(typeof self !== 'undefined' ? self : this);
