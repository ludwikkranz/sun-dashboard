/*
 * Radar section: the last hour of measured radar, then two hours of forecast rain, labelled relative to now
 * (-30 min, Now, +30 min). Tiles, animation and the forecast grid only run while the section is on screen.
 */
(function () {
  'use strict';
  const SD = window.SD;
  const AHEAD = [15, 30, 45, 60, 75, 90, 105, 120];
  const rel = (m) => (m === 0 ? 'Now' : (m < 0 ? '−' : '+') + Math.abs(m));

  // The Bureau of Meteorology's radar colours: [rain rate in mm/h from, colour]
  const BOM = [[0.2, 0xf5f5ff], [0.5, 0xb4b4ff], [1.5, 0x7878ff], [2.5, 0x1414ff], [4, 0x00d8c3], [6, 0x009690], [10, 0x006666], [15, 0xffff00],
    [20, 0xffc800], [35, 0xff9600], [50, 0xff6400], [80, 0xff0000], [120, 0xc80000], [200, 0x780000], [360, 0x280000]];
  function bomColour(mm) { let c = -1; for (const [from, col] of BOM) { if (mm < from) break; c = col; } return c; }
  // RainViewer's free tiles come in one colour scheme only. This is its published table for 15..65 dBZ,
  // used to turn each pixel back into a rain rate (Marshall-Palmer: Z = 200 R^1.6) and then into the BOM colour.
  const RV = '88ddee,6cd1eb,51c5e8,36bae5,1baee2,00a3e0,009ad5,0091ca,0088bf,007fb4,0077aa,0070a3,00699c,006295,005b8e,005588,005180,004e78,004a70,004768,ffee00,ffe000,ffd200,ffc500,ffb700,ffaa00,ff9f00,ff9500,ff8b00,ff8100,ff4400,f23600,e62800,d91b00,cd0d00,c10000,a80000,8f0000,760000,5d0000,ffaaff,ff9fff,ff95ff,ff8bff,ff81ff,ff77ff,ff6cff,ff62ff,ff58ff,ff4eff,ffffff'.split(',');
  const rate = (dbz) => Math.pow(Math.pow(10, dbz / 10) / 200, 1 / 1.6);
  const lookup = new Map();
  RV.forEach((hex, i) => { const k = parseInt(hex, 16); if (!lookup.has(k)) lookup.set(k, bomColour(rate(15 + i))); });
  function toBom(r, g, b, a) {
    if (a < 170) return -1;                       // below 12 dBZ (0.2 mm/h): BOM doesn't draw it
    if (a < 255) return BOM[0][1];                // 12-14 dBZ
    const k = (r << 16) | (g << 8) | b;
    if (!lookup.has(k)) { // not in the table (shouldn't happen): use the closest colour
      let best = 0, bd = Infinity;
      RV.forEach((hex, i) => { const v = parseInt(hex, 16), d = ((v >> 16) - r) ** 2 + (((v >> 8) & 255) - g) ** 2 + ((v & 255) - b) ** 2; if (d < bd) { bd = d; best = i; } });
      if (lookup.size < 2000) lookup.set(k, bomColour(rate(15 + best)));
      return bomColour(rate(15 + best));
    }
    return lookup.get(k);
  }
  function recolour(ctx, w, h) {
    const im = ctx.getImageData(0, 0, w, h), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const c = toBom(d[i], d[i + 1], d[i + 2], d[i + 3]);
      if (c < 0) { d[i + 3] = 0; continue; }
      d[i] = c >> 16; d[i + 1] = (c >> 8) & 255; d[i + 2] = c & 255; d[i + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }
  const radarLayer = (base) => {
    const l = L.gridLayer({ maxNativeZoom: 7, maxZoom: 12, opacity: 0, zIndex: 5, className: 'rainlayer' });
    l.createTile = (p, done) => {
      const c = document.createElement('canvas'), img = new Image();
      c.width = c.height = 256;
      img.crossOrigin = 'anonymous';
      img.onload = () => { try { const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); recolour(g, 256, 256); done(null, c); } catch (e) { done(e, c); } };
      img.onerror = () => done(new Error('radar tile'), c);
      img.src = `${base}/256/${p.z}/${p.x}/${p.y}/2/1_0.png`;
      return c;
    };
    return l;
  };

  // Forecast grid at one time -> picture in the same colours. mm per 15 min in.
  function paint(g, k) {
    const px = 40, size = (g.n - 1) * px + 1, c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d'), im = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = Math.min(g.n - 2, Math.floor(x / px)), gy = Math.min(g.n - 2, Math.floor(y / px)), fx = x / px - gx, fy = y / px - gy;
      const at = (i, j) => (g.mm[j * g.n + i][k] || 0) * 4; // mm per hour
      const v = (at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx) * (1 - fy) + (at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx) * fy;
      const col = bomColour(v), i = (y * size + x) * 4;
      if (col >= 0) { im.data[i] = col >> 16; im.data[i + 1] = (col >> 8) & 255; im.data[i + 2] = col & 255; im.data[i + 3] = 255; }
    }
    ctx.putImageData(im, 0, 0);
    return c.toDataURL();
  }

  SD.radarColours = { BOM, bomColour, toBom };
  SD.radarView = function ({ map: el, label, line, play }) {
    if (!window.L) { el.innerHTML = '<div class="radar-missing">Radar map library failed to load</div>'; return { show() {}, hide() {}, zoom() {} }; }
    const c = SD.config.beach;
    const map = L.map(el, { zoomControl: false, fadeAnimation: false, zoomAnimation: false, keyboard: false, scrollWheelZoom: false, // leave the wheel and one-finger drags to page scrolling
      dragging: !L.Browser.mobile, minZoom: 6, maxZoom: 11 }).setView([c.lat, c.lon], 8);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 12, attribution: 'Tiles © Esri · Radar © RainViewer · Forecast Open-Meteo' }).addTo(map);
    L.circleMarker([c.lat, c.lon], { radius: 7, weight: 3, color: '#fff', fillColor: '#111', fillOpacity: 1 }).addTo(map);
    const layers = new Map(); // key -> layer
    let frames = [], pos = 0, hold = 0, timer = null, visible = false, playing = true;

    function build() {
      const r = SD.state.radar && SD.state.radar.data, g = SD.state.raingrid && SD.state.raingrid.data, next = [];
      if (r && r.frames.length) {
        const last = r.frames[r.frames.length - 1].time;
        // The newest radar picture is "now" (normally 5-15 min old). If the radar has stalled, say how old it really is.
        const late = Date.now() - last * 1000 > 25 * 60e3 ? Math.round((Date.now() - last * 1000) / 600e3) * 10 : 0;
        r.frames.forEach((f) => next.push({ key: f.path, min: Math.round((f.time - last) / 600) * 10 - late, make: () => radarLayer(r.host + f.path) }));
      }
      if (g) AHEAD.forEach((m) => {
        const want = Date.now() + m * 60e3, k = g.times.findIndex((t) => Math.abs(t - want) <= 7.5 * 60e3);
        if (k < 0) return; // forecast too old to reach this far
        const e = g.left + g.step * (g.n - 1), s = g.top - g.step * (g.n - 1);
        next.push({ key: 'f' + g.times[k], min: m, forecast: true, make: () => L.imageOverlay(paint(g, k), [[s, g.left], [g.top, e]], { opacity: 0, zIndex: 5, className: 'rainlayer' }) });
      });
      const keep = new Set(next.map((f) => f.key)), was = frames[pos] && frames[pos].min;
      for (const [k, l] of layers) if (!keep.has(k)) { map.removeLayer(l); layers.delete(k); }
      next.forEach((f) => { if (!layers.has(f.key)) { const l = f.make(); l.addTo(map); layers.set(f.key, l); } });
      frames = next;
      line.innerHTML = frames.map((f, i) => `<button data-i="${i}" class="${f.forecast ? 'fc' : ''} ${f.min % 30 ? 'minor' : ''}" aria-label="${rel(f.min)} minutes">${f.min % 30 ? '' : rel(f.min)}</button>`).join('');
      const same = frames.findIndex((f) => f.min === was);
      display(same >= 0 ? same : Math.max(0, frames.findIndex((f) => f.min === 0)));
    }
    function display(i) {
      if (!frames.length) { label.textContent = 'Waiting for radar'; return; }
      pos = (i + frames.length) % frames.length;
      frames.forEach((f, k) => layers.get(f.key).setOpacity(k === pos ? 0.8 : 0));
      const f = frames[pos];
      label.textContent = rel(f.min) + (f.min ? ' min' : '') + (f.forecast ? ' · forecast' : '');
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
    ['radar', 'raingrid'].forEach((k) => SD.on(k, () => visible && build()));
    window.addEventListener('resize', () => map.invalidateSize());
    SD.sources.raingrid.active = () => visible;

    return {
      map,
      show() {
        if (visible) return;
        visible = true;
        map.invalidateSize();
        build();
        if (SD.ageOf('raingrid') > SD.sources.raingrid.interval) SD.refresh('raingrid');
        clearInterval(timer); timer = setInterval(step, 500);
      },
      hide() { visible = false; clearInterval(timer); },
      zoom(d) { map.setZoom(map.getZoom() + d); },
      frames: () => frames.map((f) => f.min),
    };
  };
})();
