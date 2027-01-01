/*
 * Rain nowcast: measures how the rain has been moving on the last radar pictures, so the map can carry the newest
 * picture forward along that motion. Fields are square, row by row, intensity 0 = dry. No growth or decay is predicted.
 */
(function (root) {
  'use strict';
  const NODES = 5; // motion is worked out at NODES x NODES places and blended in between

  // How well picture a, moved by (dx, dy), matches picture b. pts: wet pixels of a as [x, y, value, weight].
  function overlap(pts, b, n, dx, dy) {
    let s = 0, w = 0;
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i] + dx, y = pts[i + 1] + dy;
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const v = pts[i + 2], q = b[y * n + x], k = pts[i + 3];
      s += k * (v < q ? v : q); w += k * (v > q ? v : q);
    }
    return w ? s / w : 0;
  }
  // Best shift per step near (cx, cy), all pairs together, to a fraction of a pixel.
  function search(pairs, n, cx, cy, reach) {
    const lag = pairs[0].lag, score = new Map();
    const at = (x, y) => { const k = x + ',' + y; if (!score.has(k)) score.set(k, pairs.reduce((s, p) => s + overlap(p.pts, p.b, n, x, y), 0)); return score.get(k); };
    const X = Math.round(cx * lag), Y = Math.round(cy * lag), R = Math.round(reach * lag);
    let bx = X, by = Y, best = -1;
    for (let y = Y - R; y <= Y + R; y += 2) for (let x = X - R; x <= X + R; x += 2) if (at(x, y) > best) { best = at(x, y); bx = x; by = y; }
    const mx = bx, my = by;
    for (let y = my - 1; y <= my + 1; y++) for (let x = mx - 1; x <= mx + 1; x++) if (at(x, y) > best) { best = at(x, y); bx = x; by = y; }
    const peak = (a, b, c) => { const d = a - 2 * b + c; return d < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0; };
    return { x: (bx + peak(at(bx - 1, by), best, at(bx + 1, by))) / lag, y: (by + peak(at(bx, by - 1), best, at(bx, by + 1))) / lag, score: best / pairs.length };
  }
  // fields: oldest to newest, equal time apart. Returns motion in pixels per step, or null when there's too little rain to tell.
  function motion(fields, n, { maxSpeed = 9, local = true } = {}) {
    const lag = Math.min(2, fields.length - 1), pairs = [];
    if (lag < 1) return null;
    for (let i = Math.max(0, fields.length - 1 - lag - 2); i + lag < fields.length; i++) {
      const a = fields[i], pts = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (a[y * n + x]) pts.push(x, y, a[y * n + x], 1);
      if (pts.length >= 4 * 25) pairs.push({ pts, b: fields[i + lag], lag });
    }
    if (!pairs.length) return null;
    const thin = pairs.map((p) => { const k = Math.ceil(p.pts.length / 4 / 6000); return k < 2 ? p : { ...p, pts: p.pts.filter((_, i) => ((i >> 2) % k) === 0) }; });
    const all = search(thin, n, 0, 0, maxSpeed);
    if (all.score < 0.08) return null;
    const u = [], v = [], size = n / (NODES - 1);
    for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) {
      let dx = all.x, dy = all.y;
      if (local) {
        let mass = 0;
        const near = pairs.map((p) => {
          const pts = [];
          for (let q = 0; q < p.pts.length; q += 4) {
            const d2 = ((p.pts[q] - i * size) ** 2 + (p.pts[q + 1] - j * size) ** 2) / (size * size);
            if (d2 < 2.25) { const w = Math.exp(-1.5 * d2); pts.push(p.pts[q], p.pts[q + 1], p.pts[q + 2], w); mass += w; }
          }
          const k = Math.ceil(pts.length / 4 / 2500);
          return { ...p, pts: k < 2 ? pts : pts.filter((_, z) => ((z >> 2) % k) === 0) };
        });
        if (mass > 60) {
          const m = search(near, n, all.x, all.y, 2.5), trust = (mass / (mass + 400)) * Math.min(1, m.score / 0.3);
          dx += (m.x - all.x) * trust; dy += (m.y - all.y) * trust;
        }
      }
      u.push(dx); v.push(dy);
    }
    return revive({ u, v, all, n });
  }
  // Gives a measured motion (plain numbers, so it can be sent to a worker) its look-up.
  function revive({ u, v, all, n }) {
    const size = n / (NODES - 1);
    return { u, v, all, n, at(x, y) { // blended between the nodes; x, y in 0..n
      const gx = Math.max(0, Math.min(NODES - 1.0001, x / size)), gy = Math.max(0, Math.min(NODES - 1.0001, y / size)), i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * NODES + i;
      const mix = (a) => (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + NODES] * (1 - fx) + a[k + NODES + 1] * fx) * fy;
      return [mix(u), mix(v)];
    } };
  }
  // Where the rain at (x, y) will have come from, "steps" radar pictures earlier.
  function origin(m, x, y, steps) {
    const parts = Math.max(1, Math.ceil(steps / 3)), h = steps / parts;
    for (let i = 0; i < parts; i++) { const [dx, dy] = m.at(x, y); x -= dx * h; y -= dy * h; }
    return [x, y];
  }
  const api = { motion, origin, revive };
  if (typeof module !== 'undefined') module.exports = api; else (root.SD = root.SD || {}).nowcast = api;
})(typeof self !== 'undefined' ? self : this);
