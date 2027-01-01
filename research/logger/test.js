// Offline check with made-up services: a band of rain moving east at a known speed must be measured and forecast right.
//   node research/logger/test.js
// To check STEPS and the map scores too (needs pysteps): PYTHON=<python with pysteps> node research/logger/test.js
const zlib = require('zlib'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
if (process.argv[2] !== 'child') {
  for (const mode of ['ok', 'partial']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'log-'));
    const work = path.join(dir, 'work'), keep = path.join(dir, 'keep');
    console.log(execFileSync(process.execPath, [__filename, 'child', dir, mode, work], { encoding: 'utf8' }).trim());
    if (process.env.PYTHON) console.log(execFileSync(process.env.PYTHON, [path.join(__dirname, 'maps.py'), dir, work, keep], { encoding: 'utf8' }).trim());
    const read = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.gz'))))));
    const d = read(), T0 = 1800000000;
    assert.equal(Object.keys(d.radar.measured).length, 13);
    assert.equal(Object.keys(d.radar.ours).length, 9);
    let n = 0, bad = 0, wet = 0;
    for (const t in d.radar.ours) for (const s in d.sites) d.radar.ours[t][s].forEach((v, k) => {
      const seen = d.radar.measured[+t + 600 * (k + 1)]; if (!seen) return;
      n++; if (seen[s][0] >= 20) wet++; if (Math.abs(seen[s][1] - v[1]) > 12) bad++;
    });
    assert(n > 100 && wet > 20 && wet < n - 20, 'the test storm must be both over and off the sites');
    assert(bad / n < 0.05, `${bad} of ${n} forecasts missed a storm moving in a straight line`);
    assert(Math.abs(d.radar.ours[T0 + 12 * 600].motion[0] - 3) < 0.3, 'speed');
    // Our best model and STEPS: the chance must be high where the rain then was, and low elsewhere
    const best = 'stomps-' + require('../../js/stomps.js').VERSION;
    assert.equal(Object.keys(d.radar.chance[best]).length, 8);
    for (const m in d.radar.chance) {
      const c = { wet: [], dry: [] };
      for (const t in d.radar.chance[m]) for (const s in d.sites) d.radar.chance[m][t][s].slice(0, 6).forEach((v, k) => { const seen = d.radar.measured[+t + 600 * (k + 1)]; if (seen && v[1] != null) (seen[s][1] >= 80 ? c.wet : seen[s][1] <= 20 ? c.dry : []).push(v[1]); });
      const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      console.log(`${m}: says ${mean(c.wet).toFixed(0)}% where it then rained (${c.wet.length}), ${mean(c.dry).toFixed(0)}% where it stayed dry (${c.dry.length})`);
      assert(mean(c.wet) > mean(c.dry) + 20, m + ' must tell wet from dry');
    }
    if (process.env.PYTHON) {
      const sc = d.radar.scores; assert(sc.length === 28 && sc.every((q) => q.error[best] < q.error.still), 'map scores');
      // A second run with the same pictures must not score anything twice
      execFileSync(process.env.PYTHON, [path.join(__dirname, 'maps.py'), dir, work, keep]); assert.equal(read().radar.scores.length, 0);
      fs.writeFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.gz'))), zlib.gzipSync(JSON.stringify(d)));
    }
    const board = require('./score.js').main(dir)[best]; if (process.env.PYTHON) assert(board.map && board.places);
    if (mode === 'ok') assert(d.errors.length === 0 && Object.keys(d.models).length === 12 && d.metar.length === 1);
    else assert(d.metar === null && Object.keys(d.models).length === 11 && d.errors.length === 2, d.errors.join());
    console.log(`${mode}: ok, ${n} forecasts checked, ${wet} wet`);
  }
} else {
  const T0 = 1800000000, mode = process.argv[4], S = 512;
  const crc = (b) => zlib.crc32(b), chunk = (k, d) => { const b = Buffer.concat([Buffer.from(k, 'latin1'), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const wetAt = (X, Y, i) => { const x = X - 12 * i - 60000; return Math.sin(x / 40) + Math.sin(Y / 31 + x / 90) + Math.sin(x / 17 + Y / 57) > 1.1; };
  const tile = (i, tx, ty) => { // colour 00a3e0 = 20 dBZ
    const raw = Buffer.alloc((S * 4 + 1) * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (wetAt(tx * S + x, ty * S + y, i)) raw.writeUInt32BE(0x00a3e0ff, y * (S * 4 + 1) + 1 + x * 4);
    const h = Buffer.alloc(13); h.writeUInt32BE(S); h.writeUInt32BE(S, 4); h[8] = 8; h[9] = 6;
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };
  global.fetch = async (u) => {
    const url = new URL(u), json = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (url.host === 'aviationweather.gov') return mode === 'partial' ? json({}, 400) : json([{ icaoId: 'YSSY', obsTime: T0, rawOb: 'METAR YSSY' }]);
    if (url.host === 'api.open-meteo.com') {
      if (mode === 'partial' && url.searchParams.get('models') === 'jma_gsm') return json({ error: true }, 400);
      const h = { time: Array.from({ length: 36 }, (_, i) => T0 + i * 3600) }; url.searchParams.get('hourly').split(',').forEach((v) => { h[v] = h.time.map(() => 1); });
      return json(url.searchParams.get('latitude').split(',').map(() => ({ hourly: h })));
    }
    if (url.host === 'api.rainviewer.com') return json({ generated: T0, host: 'https://tilecache.rainviewer.com', radar: { past: Array.from({ length: 13 }, (_, i) => ({ time: T0 + i * 600, path: '/v2/radar/f' + i })) } });
    const m = url.pathname.match(/\/f(\d+)\/512\/7\/(\d+)\/(\d+)\/2\/1_0\.png$/); assert(m, u);
    return new Response(tile(+m[1], +m[2], +m[3]));
  };
  process.argv = [process.argv[0], require.resolve('./log.js'), process.argv[3], process.argv[5]];
  const M = require('module'); M._load(require.resolve('./log.js'), null, true);
}
