/*
 * Scoreboard from the saved log files: our best model against STEPS, simple radar motion and the weather models.
 *   node research/logger/score.js <folder with .json.gz files>
 * Error = Brier score x 1000: the squared gap between the chance given and what happened (1 or 0). Lower is better.
 * Every line of a table is scored on exactly the same moments. Ranges come from resampling whole (UTC) days.
 */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const RAIN = 20, MM = 0.2; // dBZ on the radar; mm in the hour for a weather model to have "said rain"
const files = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.json.gz')).sort().map((f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f)))));
const day = (t) => Math.floor(t / 86400);

// rows: { day, w, e: { name: error } } -> table on the rows that have all of the names
function table(rows, names, rival, title) {
  const use = rows.filter((r) => names.every((n) => r.e[n] != null)), days = [...new Set(use.map((r) => r.day))];
  if (!use.length) { console.log(`${title}: nothing to score yet\n`); return null; }
  const sums = days.map((d) => { const o = Object.fromEntries(names.map((n) => [n, 0])); let w = 0; use.forEach((r) => { if (r.day === d) { w += r.w; names.forEach((n) => { o[n] += r.w * r.e[n]; }); } }); return { o, w }; });
  const total = (pick, n) => pick.reduce((a, s) => a + s.o[n], 0), W = sums.reduce((a, s) => a + s.w, 0), less = (pick, n) => 100 * (1 - total(pick, n) / total(pick, rival));
  let seed = 1; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), draws = Array.from({ length: 1000 }, () => sums.map(() => sums[(rnd() * sums.length) | 0])).filter((p) => total(p, rival) > 0);
  console.log(`${title} (${use.length} scores, ${days.length} day${days.length > 1 ? 's' : ''})`);
  const out = {};
  names.slice().sort((a, b) => total(sums, a) - total(sums, b)).forEach((n) => {
    const v = draws.map((p) => less(p, n)).sort((a, b) => a - b), range = days.length >= 5 ? ` (${v[(v.length * 0.025) | 0].toFixed(0)} to ${v[(v.length * 0.975) | 0].toFixed(0)})` : '';
    out[n] = total(sums, n) / W;
    console.log(`  ${n.padEnd(34)}${out[n].toFixed(2).padStart(8)}${n === rival || !total(sums, rival) ? '' : `   ${less(sums, n).toFixed(1).padStart(6)}% less than ${rival}${range}`}`);
  });
  console.log();
  return out;
}

function main(dir) {
  const logs = files(dir), maps = new Map(), seen = {}, said = new Map(), names = new Set(), models = {};
  for (const L of logs) {
    const R = L.radar;
    for (const m in L.models || {}) (models[m] = models[m] || []).push({ ...L.models[m], vars: L.vars });
    if (!R) continue;
    for (const s of R.scores || []) { const k = s.from + '+' + s.min; maps.set(k, { ...(maps.get(k) || s), error: { ...(maps.get(k) || {}).error, ...s.error } }); }
    Object.assign(seen, R.measured);
    const put = (name, t, s, f) => { const k = t + ' ' + s; if (!said.has(k)) said.set(k, {}); said.get(k)[name] = f; };
    for (const t in R.ours) for (const s in L.sites) put('moved', t, s, R.ours[t][s].map((v) => +(v[0] >= RAIN)));
    for (const n in R.chance || {}) { names.add(n); for (const t in R.chance[n]) for (const s in L.sites) put(n, t, s, R.chance[n][t][s].map((v) => v[0] == null ? null : v[0] / 100)); }
  }
  const ours = [...names].filter((n) => n !== 'steps').sort(), out = {};
  const score = [...maps.values()].map((s) => ({ day: day(s.from), min: s.min, w: s.squares, e: Object.fromEntries(Object.entries(s.error).map(([n, v]) => [n, v / 10])) }));
  console.log(`${logs.length} files. Rain = ${RAIN} dBZ or more on RainViewer's radar.\n`);
  for (const b of ours) {
    const all = [b, 'steps', 'steps-endless', 'moved', 'still'];
    out[b] = { map: table(score.filter((r) => r.min >= 30 && r.min <= 90), all, 'steps', `MAP, ${b}: every km within 100 km of Maroubra, 30 to 90 min ahead`) };
    [[10, 30], [40, 60], [70, 120]].forEach(([a, z]) => table(score.filter((r) => r.min >= a && r.min <= z), all, 'steps', `  ${a} to ${z} min`));
    const rows = [];
    for (const [k, f] of said) {
      const [t, s] = k.split(' '); if (!f[b]) continue;
      // the newest answer of each weather model that we had fetched by the time of that radar picture (pictures arrive minutes late)
      const wm = Object.entries(models).map(([m, l]) => [m, l.filter((x) => x.fetched <= +t + 600).sort((x, y) => y.fetched - x.fetched)[0]]).filter(([, x]) => x && +t - x.fetched < 3 * 3600);
      for (let q = 1; q <= 12; q++) {
        const at = +t + 600 * q, real = seen[at] && seen[at][s]; if (!real) continue;
        const y = +(real[0] >= RAIN), e = {}; for (const n in f) if (f[n][q - 1] != null) e[n] = 1000 * (f[n][q - 1] - y) ** 2;
        for (const [m, x] of wm) { const v = (x[s][x.vars.indexOf('precipitation')] || [])[Math.ceil((at - x.t0) / 3600)]; if (v != null) e[m] = 1000 * (+(v >= MM) - y) ** 2; }
        rows.push({ day: day(at), w: 1, min: q * 10, e });
      }
    }
    const wm = Object.keys(models).filter((m) => rows.some((r) => r.e[m] != null));
    out[b].places = table(rows, [b, 'steps', 'moved', ...wm], 'steps', `PLACES, ${b}: rain right at the five places, 10 to 120 min ahead. Weather models say yes or no (${MM} mm or more in that hour), which costs them`);
  }
  return out;
}
module.exports = { main };
if (require.main === module) main(process.argv[2] || '.');
