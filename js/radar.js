/*
 * Radar slide: the last hour of measured radar, then two hours of forecast rain, labelled relative to now
 * (-30 min, Now, +30 min). Tiles, animation and the forecast grid only run while the slide is on screen.
 */
(function () {
  'use strict';
  const SD = window.SD;
  const AHEAD = [30, 60, 90, 120];
  const rel = (m) => (m === 0 ? 'Now' : (m < 0 ? '−' : '+') + Math.abs(m));

  // Forecast grid at one time -> small smooth picture. mm per 15 min in, colours roughly match the radar's.
  function paint(g, k) {
    const px = 12, size = (g.n - 1) * px + 1, c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d'), im = ctx.createImageData(size, size);
    const stops = [[0.1, [150, 215, 240, 0]], [0.4, [110, 190, 235, 170]], [2, [0, 120, 200, 210]], [8, [0, 60, 140, 230]], [20, [255, 220, 0, 240]], [50, [230, 40, 20, 250]]];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = Math.min(g.n - 2, Math.floor(x / px)), gy = Math.min(g.n - 2, Math.floor(y / px)), fx = x / px - gx, fy = y / px - gy;
      const at = (i, j) => (g.mm[j * g.n + i][k] || 0) * 4; // mm per hour
      const v = (at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx) * (1 - fy) + (at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx) * fy;
      if (v <= stops[0][0]) continue;
      let s = 1; while (s < stops.length - 1 && v > stops[s][0]) s++;
      const f = Math.min(1, (v - stops[s - 1][0]) / (stops[s][0] - stops[s - 1][0]));
      for (let q = 0; q < 4; q++) im.data[(y * size + x) * 4 + q] = stops[s - 1][1][q] + (stops[s][1][q] - stops[s - 1][1][q]) * f;
    }
    ctx.putImageData(im, 0, 0);
    return c.toDataURL();
  }

  SD.radarSlide = function ({ map: el, label, line }) {
    if (!window.L) { el.innerHTML = '<div class="radar-missing">Radar map library failed to load</div>'; return { show() {}, hide() {}, zoom() {} }; }
    const c = SD.config.beach;
    const map = L.map(el, { zoomControl: false, fadeAnimation: false, zoomAnimation: false, keyboard: false, minZoom: 6, maxZoom: 11 }).setView([c.lat, c.lon], 8);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 12, attribution: 'Tiles © Esri · Radar © RainViewer · Forecast Open-Meteo' }).addTo(map);
    L.circleMarker([c.lat, c.lon], { radius: 7, weight: 3, color: '#fff', fillColor: '#e0452b', fillOpacity: 1 }).addTo(map);
    const layers = new Map(); // key -> layer
    let frames = [], pos = 0, hold = 0, timer = null, visible = false, pausedUntil = 0;

    function build() {
      const r = SD.state.radar && SD.state.radar.data, g = SD.state.raingrid && SD.state.raingrid.data, next = [];
      if (r && r.frames.length) {
        const last = r.frames[r.frames.length - 1].time;
        // The newest radar picture is "now" (normally 5-15 min old). If the radar has stalled, say how old it really is.
        const late = Date.now() - last * 1000 > 25 * 60e3 ? Math.round((Date.now() - last * 1000) / 600e3) * 10 : 0;
        r.frames.forEach((f) => next.push({ key: f.path, min: Math.round((f.time - last) / 600) * 10 - late, make: () => L.tileLayer(`${r.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { maxNativeZoom: 7, maxZoom: 12, opacity: 0, zIndex: 5 }) }));
      }
      if (g) AHEAD.forEach((m) => {
        const want = Date.now() + m * 60e3, k = g.times.findIndex((t) => Math.abs(t - want) <= 7.5 * 60e3);
        if (k < 0) return; // forecast too old to reach this far
        const e = g.left + g.step * (g.n - 1), s = g.top - g.step * (g.n - 1);
        next.push({ key: 'f' + g.times[k], min: m, forecast: true, make: () => L.imageOverlay(paint(g, k), [[s, g.left], [g.top, e]], { opacity: 0, zIndex: 5 }) });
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
      frames.forEach((f, k) => layers.get(f.key).setOpacity(k === pos ? 0.75 : 0));
      const f = frames[pos];
      label.textContent = rel(f.min) + (f.min ? ' min' : '') + (f.forecast ? ' · forecast' : '');
      [...line.children].forEach((b, k) => b.classList.toggle('on', k === pos));
    }
    function step() {
      if (Date.now() < pausedUntil) return;
      if (frames[pos] && (frames[pos].min === 0 || pos === frames.length - 1) && hold++ < 3) return; // linger on now and on the end
      hold = 0;
      display(pos + 1);
    }
    line.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pausedUntil = Date.now() + 30e3; hold = 0; display(+b.dataset.i); } });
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
        clearInterval(timer); timer = setInterval(step, 800);
      },
      hide() { visible = false; clearInterval(timer); },
      zoom(d) { map.setZoom(map.getZoom() + d); },
      frames: () => frames.map((f) => f.min),
    };
  };
})();
