/*
 * Shared render helpers: SVG charts (wind, tide, UV), weather icons, radar map.
 * Charts are plain SVG strings sized by viewBox, so they scale with the layout and cost nothing to redraw.
 */
(function () {
  'use strict';
  const SD = window.SD;
  const W = (SD.W = {});
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  W.esc = esc;
  W.set = (root, sel, val) => { const el = (root || document).querySelector(sel); if (el && el.textContent !== String(val)) el.textContent = val; };
  W.html = (root, sel, val) => { const el = (root || document).querySelector(sel); if (el && el._h !== val) { el.innerHTML = val; el._h = val; } };
  W.r0 = (x) => (x == null || isNaN(x) ? '–' : Math.round(x));
  W.r1 = (x) => (x == null || isNaN(x) ? '–' : (Math.round(x * 10) / 10).toFixed(1));

  // ---------------------------------------------------------------- icons (stroke-based, inherit currentColor)
  const ICON = {
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 11 3.75 3.75 0 0 0 7 18.5z"/>',
    rain: '<path d="M7 15.5h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 8 3.75 3.75 0 0 0 7 15.5z"/><path d="M8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5"/>',
    storm: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 7 3.75 3.75 0 0 0 7 14.5z"/><path d="M12.5 14.5 10.5 18h3l-2 3.5"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
    snow: '<path d="M7 15.5h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 8 3.75 3.75 0 0 0 7 15.5z"/><path d="M9 19.5h.01M12 21h.01M15 19.5h.01"/>',
    partlyDay: '<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.5v1.3M2.5 8.5h1.3M4.3 4.3l.9.9M12.7 4.3l-.9.9"/><path d="M9 19.5h8.5a3.5 3.5 0 0 0 .5-6.96 5.2 5.2 0 0 0-9.9.96A3.25 3.25 0 0 0 9 19.5z"/>',
    partlyNight: '<path d="M12 7.5A4.5 4.5 0 0 1 6.5 3a4.6 4.6 0 1 0 5.5 4.5z"/><path d="M9 19.5h8.5a3.5 3.5 0 0 0 .5-6.96 5.2 5.2 0 0 0-9.9.96A3.25 3.25 0 0 0 9 19.5z"/>',
    sunrise: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 3v5M9 6l3-3 3 3M4.5 12.5l1.4 1M19.5 12.5l-1.4 1"/>',
    sunset: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 3v5M9 5l3 3 3-3M4.5 12.5l1.4 1M19.5 12.5l-1.4 1"/>',
    wave: '<path d="M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M7 10c0-3.5 3-6 6.5-6"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    thermo: '<path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0z"/>',
  };
  W.icon = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;
  W.weatherIcon = (code, isDay, cls) => {
    const k = SD.weatherKind(code);
    const map = { clear: isDay ? 'sun' : 'moon', partly: isDay ? 'partlyDay' : 'partlyNight', cloud: 'cloud', fog: 'fog', drizzle: 'rain', rain: 'rain', showers: 'rain', storm: 'storm', snow: 'snow' };
    return W.icon(map[k] || 'cloud', cls);
  };
  // Arrow pointing where the wind is GOING (from + 180), the convention on most wind maps.
  W.windArrow = (fromDeg, cls = '') => `<svg class="ico arrow ${cls}" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(${(fromDeg + 180) % 360} 12 12)"><path d="M12 1.5 19.5 10 H14.6 V22.5 H9.4 V10 H4.5 Z" fill="currentColor"/></g></svg>`;

  // ---------------------------------------------------------------- wind chart (next N hours)
  // Bars = mean wind, tick above = gust, arrows under the bars every 2-3 h. One series, one colour.
  W.windChart = function (hourly, opts = {}) {
    const hours = opts.hours || 24;
    const now = Date.now();
    const rows = hourly.filter((h) => h.t >= now - 3600e3 + 1).slice(0, hours);
    if (!rows.length) return '';
    const w = opts.width || 600, h = opts.height || 200;
    const padL = 34, padR = 6, padT = 14, padB = 52;
    const max = Math.max(30, Math.ceil(Math.max(...rows.map((r) => r.wind_gusts_10m || 0)) / 10) * 10);
    const iw = (w - padL - padR) / rows.length;
    const y = (v) => padT + (h - padT - padB) * (1 - v / max);
    const every = rows.length > 16 ? 3 : 2;
    let s = `<svg class="chart wind-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Wind forecast, next ${rows.length} hours">`;
    // gridlines every 10 km/h
    for (let v = 0; v <= max; v += 10) {
      s += `<line class="grid" x1="${padL}" x2="${w - padR}" y1="${y(v)}" y2="${y(v)}"/>`;
      s += `<text class="axis" x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    }
    rows.forEach((r, i) => {
      const x = padL + i * iw;
      const bw = Math.max(2, iw - 2);
      const top = y(r.wind_speed_10m || 0);
      const strong = r.wind_speed_10m >= 30;
      s += `<path class="bar${strong ? ' strong' : ''}" d="M${x + 1},${y(0)} V${top + 3} q0,-3 3,-3 h${bw - 6} q3,0 3,3 V${y(0)} Z"/>`;
      if (r.wind_gusts_10m != null) s += `<line class="gust" x1="${x + 1}" x2="${x + 1 + bw}" y1="${y(r.wind_gusts_10m)}" y2="${y(r.wind_gusts_10m)}"/>`;
      if (i % every === 0) {
        const cx = x + iw / 2;
        s += `<g transform="translate(${cx},${h - padB + 16}) rotate(${(r.wind_direction_10m + 180) % 360})"><path class="dir" d="M0,-8 5,7 0,4 -5,7z"/></g>`;
        s += `<text class="axis" x="${cx}" y="${h - 8}" text-anchor="middle">${i === 0 ? 'now' : SD.fmtHour(r.t)}</text>`;
      }
    });
    s += `<text class="unit" x="${padL - 6}" y="${padT - 3}" text-anchor="end">km/h</text>`;
    s += '</svg>';
    return s;
  };

  // ---------------------------------------------------------------- tide chart
  W.tideChart = function (marine, opts = {}) {
    const now = Date.now();
    const from = now - (opts.before || 3) * 3600e3, to = now + (opts.after || 21) * 3600e3;
    const pts = marine.hourly.filter((r) => r.t >= from - 3600e3 && r.t <= to + 3600e3 && r.sea_level_height_msl != null);
    if (pts.length < 3) return '';
    const w = opts.width || 600, h = opts.height || 180;
    const padL = 6, padR = 6, padT = 34, padB = 26;
    const vals = pts.map((p) => p.sea_level_height_msl);
    const lo = Math.min(...vals) - 0.05, hi = Math.max(...vals) + 0.05;
    const x = (t) => padL + (w - padL - padR) * (t - from) / (to - from);
    const y = (v) => padT + (h - padT - padB) * (1 - (v - lo) / (hi - lo));
    // Smooth curve via Catmull-Rom -> cubic Bezier
    let d = `M${x(pts[0].t)},${y(vals[0])}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1x = x(p1.t) + (x(p2.t) - x(p0.t)) / 6, c1y = y(p1.sea_level_height_msl) + (y(p2.sea_level_height_msl) - y(p0.sea_level_height_msl)) / 6;
      const c2x = x(p2.t) - (x(p3.t) - x(p1.t)) / 6, c2y = y(p2.sea_level_height_msl) - (y(p3.sea_level_height_msl) - y(p1.sea_level_height_msl)) / 6;
      d += ` C${c1x},${c1y} ${c2x},${c2y} ${x(p2.t)},${y(p2.sea_level_height_msl)}`;
    }
    const area = d + ` L${x(pts[pts.length - 1].t)},${h - padB} L${x(pts[0].t)},${h - padB} Z`;
    let s = `<svg class="chart tide-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Tide, next 24 hours"><defs><clipPath id="tclip"><rect x="${padL}" y="0" width="${w - padL - padR}" height="${h}"/></clipPath></defs><g clip-path="url(#tclip)">`;
    s += `<path class="tide-area" d="${area}"/><path class="tide-line" d="${d}"/></g>`;
    // now marker
    s += `<line class="now" x1="${x(now)}" x2="${x(now)}" y1="${padT - 6}" y2="${h - padB}"/>`;
    marine.tides.filter((t) => t.t > from && t.t < to).forEach((t) => {
      const tx = Math.min(w - 40, Math.max(40, x(t.t)));
      const ty = y(t.h);
      s += `<circle class="tide-pt" cx="${x(t.t)}" cy="${ty}" r="5"/>`;
      const label = `${t.type === 'high' ? 'High' : 'Low'} ${SD.fmtTime(t.t)}`;
      const ly = t.type === 'high' ? ty - 12 : ty + 22;
      s += `<text class="tide-lbl" x="${tx}" y="${Math.max(14, Math.min(h - padB + 18, ly))}" text-anchor="middle">${label}</text>`;
    });
    s += `<text class="axis" x="${x(now)}" y="${h - 6}" text-anchor="middle">now</text>`;
    s += '</svg>';
    return s;
  };
  W.nextTides = (marine, n = 2) => marine.tides.filter((t) => t.t > Date.now()).slice(0, n);
  // Rising or falling right now, from the hourly series.
  W.tideTrend = (marine) => {
    const now = Date.now();
    const i = marine.hourly.findIndex((r) => r.t > now);
    if (i < 1) return null;
    return marine.hourly[i].sea_level_height_msl > marine.hourly[i - 1].sea_level_height_msl ? 'rising' : 'falling';
  };

  // ---------------------------------------------------------------- UV strip (today, daylight hours)
  W.uvStrip = function (hourly, opts = {}) {
    const now = Date.now();
    const today = SD.localDateKey(now);
    const rows = hourly.filter((r) => SD.localDateKey(r.t) === today && r.is_day);
    if (!rows.length) return '';
    const w = opts.width || 600, h = opts.height || 70;
    const padB = 20, padT = 4;
    const iw = w / rows.length;
    const max = Math.max(12, ...rows.map((r) => r.uv_index || 0));
    let s = `<svg class="chart uv-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="UV index today">`;
    rows.forEach((r, i) => {
      const v = r.uv_index || 0;
      const bh = Math.max(2, (h - padB - padT) * v / max);
      const x = i * iw + 1;
      s += `<rect class="${SD.uvCategory(v).cls} ${r.t + 3600e3 < now ? 'past' : ''}" x="${x}" y="${h - padB - bh}" width="${Math.max(2, iw - 2)}" height="${bh}" rx="2"/>`;
      if (i % 3 === 0) s += `<text class="axis" x="${x + iw / 2}" y="${h - 4}" text-anchor="middle">${SD.fmtHour(r.t)}</text>`;
    });
    const ni = rows.findIndex((r) => r.t + 3600e3 > now);
    if (ni >= 0) { const nx = ni * iw + iw * ((now - rows[ni].t) / 3600e3); s += `<line class="now" x1="${nx}" x2="${nx}" y1="0" y2="${h - padB}"/>`; }
    s += '</svg>';
    return s;
  };

  // ---------------------------------------------------------------- rain, hour by hour
  // Two charts sharing one time axis: chance (%) as an area, amount (mm) as bars. rows: [{ from, mm, prob }]
  W.rainChart = function (rows, { width: w, height: h, now = Date.now() }) {
    const L = W.rainChart.left, R = W.rainChart.right, iw = (w - L - R) / rows.length, axis = 26, gap = 34, topPad = 26;
    const mmH = Math.round((h - topPad - gap - axis) * 0.32), pH = h - topPad - gap - axis - mmH, y0 = topPad + pH, m0 = h - axis;
    const cx = (i) => L + (i + 0.5) * iw, py = (p) => y0 - (p / 100) * pH, f = (v) => v.toFixed(1);
    let s = `<svg class="rainchart" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Chance and amount of rain for the next ${rows.length} hours">`;
    const mid = rows.findIndex((r, i) => i && Math.round(SD.localHM(r.from) / 60) % 24 === 0); // drawn first, so it stays behind the labels
    if (mid > 0) s += `<line class="day" x1="${f(L + mid * iw)}" x2="${f(L + mid * iw)}" y1="${topPad - 4}" y2="${m0}"/>`;
    s += `<text class="ttl" x="${L}" y="14">Chance of rain</text>`;
    [0, 50, 100].forEach((p) => { s += `<line class="grid" x1="${L}" x2="${w - R}" y1="${f(py(p))}" y2="${f(py(p))}"/><text class="ax" x="${L - 8}" y="${f(py(p) + 4)}" text-anchor="end">${p}%</text>`; });
    const pts = rows.map((r, i) => [cx(i), py(r.prob)]);
    const line = `M${L},${f(pts[0][1])} ` + pts.map((p) => `L${f(p[0])},${f(p[1])}`).join(' ') + ` L${w - R},${f(pts[pts.length - 1][1])}`;
    s += `<path class="area" d="${line} L${w - R},${y0} L${L},${y0} Z"/><path class="line" d="${line}"/>`;
    const pk = rows.reduce((b, r, i) => (r.prob > rows[b].prob ? i : b), 0);
    if (rows[pk].prob >= 10) s += `<circle class="dot" cx="${f(cx(pk))}" cy="${f(py(rows[pk].prob))}" r="5"/><text class="val" x="${f(Math.min(w - R - 20, Math.max(L + 20, cx(pk))))}" y="${f(py(rows[pk].prob) - 11)}" text-anchor="middle">${Math.round(rows[pk].prob)}%</text>`;
    // amount
    const most = Math.max(...rows.map((r) => r.mm)), top = Math.max(2, most * 1.25), wettest = rows.findIndex((r) => r.mm === most);
    s += `<text class="ttl" x="${L}" y="${y0 + 22}">Rain each hour</text><line class="grid" x1="${L}" x2="${w - R}" y1="${m0}" y2="${m0}"/>`;
    if (most < 0.1) s += `<text class="none" x="${L}" y="${f(m0 - mmH / 2 + 6)}">None expected</text>`;
    rows.forEach((r, i) => {
      if (r.mm < 0.1) return;
      const bh = Math.max(3, (r.mm / top) * (mmH - 4)), bw = Math.min(24, iw - 2), x = cx(i) - bw / 2, q = Math.min(4, bh, bw / 2);
      s += `<path class="bar" d="M${f(x)},${m0} V${f(m0 - bh + q)} Q${f(x)},${f(m0 - bh)} ${f(x + q)},${f(m0 - bh)} H${f(x + bw - q)} Q${f(x + bw)},${f(m0 - bh)} ${f(x + bw)},${f(m0 - bh + q)} V${m0} Z"/>`;
      if (i === wettest) s += `<text class="val" x="${f(Math.min(w - R - 26, Math.max(L + 26, cx(i))))}" y="${f(m0 - bh - 6)}" text-anchor="middle">${W.r1(r.mm)} mm</text>`;
    });
    // hours, and where tomorrow starts
    const every = iw * 3 > 52 ? 3 : 6;
    rows.forEach((r, i) => {
      const hr = Math.round(SD.localHM(r.from) / 60) % 24, x = L + i * iw;
      if (hr === 0 && i && w - R - x > 90 && x - L > 125) s += `<text class="ax" x="${f(x + 6)}" y="${topPad - 8}">Tomorrow</text>`;
      if (i === 0) s += `<text class="ax" x="${L}" y="${h - 6}">Now</text>`;
      else if (hr % every === 0 && x - L > 44 && w - x > 24) s += `<text class="ax" x="${f(x)}" y="${h - 6}" text-anchor="middle">${SD.fmtTimeShort(r.from)}</text>`;
    });
    return s + `<g class="cur" visibility="hidden"><line y1="${topPad}" y2="${m0}"/></g></svg>`;
  };

  W.rainChart.left = 60; W.rainChart.right = 14;

  // ---------------------------------------------------------------- radar map (Leaflet + RainViewer)
  // RainViewer's free tiles stop at zoom 7, so we draw them at 7 and let Leaflet upscale.
  W.radarMap = function (el, opts = {}) {
    if (!window.L) { el.innerHTML = '<div class="radar-missing">Radar map library failed to load</div>'; return null; }
    const c = SD.config.beach;
    const map = L.map(el, {
      zoomControl: false, attributionControl: true, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
      boxZoom: false, keyboard: false, touchZoom: false, fadeAnimation: false, zoomAnimation: false,
    }).setView([c.lat - 0.05, c.lon - 0.12], opts.zoom || 8);
    let base = null;
    function setBase() {
      const night = document.documentElement.dataset.theme === 'night' || opts.dark;
      // Esri's gray canvas tiles: no key needed (CARTO now requires one).
      const url = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${night ? 'World_Dark_Gray_Base' : 'World_Light_Gray_Base'}/MapServer/tile/{z}/{y}/{x}`;
      if (base && base._url === url) return;
      if (base) map.removeLayer(base);
      base = L.tileLayer(url, { maxZoom: 12, attribution: 'Tiles © Esri · Radar © RainViewer' }).addTo(map);
    }
    setBase();
    SD.onTheme(setBase);
    L.circleMarker([c.lat, c.lon], { radius: 7, weight: 3, color: '#fff', fillColor: '#e0452b', fillOpacity: 1 }).addTo(map);

    const layers = new Map(); // path -> tileLayer
    let frames = [], pos = 0, anim = null;
    const label = opts.labelEl;
    function layerFor(host, f) {
      if (!layers.has(f.path)) {
        const l = L.tileLayer(`${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { maxNativeZoom: 7, maxZoom: 12, opacity: 0, tileSize: 256, zIndex: 5 });
        l.addTo(map);
        layers.set(f.path, l);
      }
      return layers.get(f.path);
    }
    function showFrame(i) {
      if (!frames.length) return;
      pos = (i + frames.length) % frames.length;
      frames.forEach((f, k) => { const l = layers.get(f.path); if (l) l.setOpacity(k === pos ? 0.75 : 0); });
      if (label) {
        const f = frames[pos];
        label.textContent = (pos === frames.length - 1 ? 'Radar ' : 'Radar ') + SD.fmtTime(f.time * 1000);
        label.classList.toggle('latest', pos === frames.length - 1);
      }
    }
    SD.on('radar', (d) => {
      const keep = new Set(d.frames.map((f) => f.path));
      // drop layers that are no longer in the frame list (avoids unbounded growth over days)
      for (const [p, l] of layers) if (!keep.has(p)) { map.removeLayer(l); layers.delete(p); }
      frames = d.frames;
      frames.forEach((f) => layerFor(d.host, f));
      showFrame(frames.length - 1);
      clearInterval(anim);
      // play the loop; hold the latest frame for longer
      let hold = 0;
      anim = setInterval(() => {
        if (pos === frames.length - 1 && hold++ < 4) return;
        hold = 0;
        showFrame(pos + 1);
      }, 700);
    });
    // Leaflet must re-measure if the container was resized (rotation, kiosk app resize)
    window.addEventListener('resize', () => map.invalidateSize());
    return map;
  };
})();

/*
 * Field binding. Layouts mark elements with data-f="name" (text) or data-h="name" (HTML) and this
 * fills them whenever the source updates. Keeps each layout file to markup and styling.
 */
(function () {
  'use strict';
  const SD = window.SD, W = SD.W;
  const r0 = W.r0, r1 = W.r1;

  function fill(fields, isHtml) {
    for (const k in fields) {
      const attr = isHtml ? 'data-h' : 'data-f';
      document.querySelectorAll(`[${attr}="${k}"]`).forEach((el) => {
        let v = fields[k];
        if (typeof v === 'function') { const w = Math.round(el.clientWidth), h = Math.round(el.clientHeight); if (!w || !h) return; v = v(w, h); }
        if (isHtml) { if (el._h !== v) { el.innerHTML = v; el._h = v; } }
        else if (el.textContent !== String(v)) el.textContent = v;
      });
    }
  }
  function cls(name, add, remove) {
    document.querySelectorAll(`[data-c="${name}"]`).forEach((el) => { remove.forEach((c) => el.classList.remove(c)); if (add) el.classList.add(add); });
  }
  W.fill = fill;

  W.bindAll = function () {
    const uvClasses = ['uv-low', 'uv-mod', 'uv-high', 'uv-vhigh', 'uv-ext', 'uv-none'];
    SD.on('weather', (w) => {
      const c = w.current;
      const now = Date.now();
      const code = SD.conditionCode(w, SD.state.inland && SD.state.inland.data);
      const todayKey = SD.localDateKey(now);
      const today = w.daily.find((d) => SD.localDateKey(d.t) === todayKey) || w.daily[0];
      const tomorrow = w.daily.find((d) => d.t > today.t);
      const rel = SD.windRelation(c.windDir);
      const uvc = SD.uvCategory(c.uv), uvMaxC = SD.uvCategory(today.uvMax);
      const prot = SD.sunProtection(w.hourly, todayKey);
      // next sunrise/sunset event
      const nextSun = [today.sunrise, today.sunset, tomorrow && tomorrow.sunrise].filter((t) => t && t > now)[0];
      // rain in the next 3 h
      const next3 = w.hourly.filter((h) => h.t > now - 3600e3 && h.t < now + 3 * 3600e3);
      const rain3 = Math.max(0, ...next3.map((h) => h.precipitation_probability || 0));
      fill({
        temp: r0(c.temp), feels: r0(c.feels), rh: r0(c.rh), cond: SD.weatherText(code),
        wind: r0(c.wind), windKn: r0(SD.knots(c.wind)), gust: r0(c.gust), gustKn: r0(SD.knots(c.gust)),
        windDir: SD.compass(c.windDir), windRel: rel,
        uv: r1(c.uv).replace(/\.0$/, ''), uvCat: uvc.label, uvMax: r0(today.uvMax), uvMaxCat: uvMaxC.label,
        uvWindow: prot ? `Sun protection ${SD.fmtTime(prot.from)} – ${SD.fmtTime(prot.to)}` : 'No sun protection needed today',
        uvWindowShort: prot ? `${SD.fmtTimeShort(prot.from)}–${SD.fmtTimeShort(prot.to)}` : 'not needed',
        sunrise: SD.fmtTime(today.sunrise), sunset: SD.fmtTime(today.sunset),
        nextSunLabel: nextSun === today.sunset ? 'Sunset' : 'Sunrise', nextSun: nextSun ? SD.fmtTime(nextSun) : '–',
        todayMax: r0(today.max), todayMin: r0(today.min), rainChance: r0(today.rainProb), rainToday: r1(today.rain),
        rain3: r0(rain3),
        tomorrowMax: tomorrow ? r0(tomorrow.max) : '–', tomorrowCond: tomorrow ? SD.weatherText(tomorrow.code) : '',
        cell: `${w.cellLat.toFixed(2)}, ${w.cellLon.toFixed(2)}`,
      });
      fill({
        condIcon: W.weatherIcon(code, c.isDay),
        windArrow: W.windArrow(c.windDir),
        windChart: (width, height) => W.windChart(w.hourly, { hours: 24, width, height }),
        windChart12: (width, height) => W.windChart(w.hourly, { hours: 12, width, height }),
        uvChart: (width, height) => W.uvStrip(w.hourly, { width, height }),
        forecast: w.daily.filter((d) => d.t >= today.t).slice(0, 3).map((d, i) =>
          `<div class="fc"><div class="fc-day">${i === 0 ? 'Today' : SD.fmtDay(d.t)}</div>${W.weatherIcon(d.code, 1)}<div class="fc-t"><b>${r0(d.max)}°</b> <span class="muted">${r0(d.min)}°</span></div><div class="fc-r">${d.rainProb ? r0(d.rainProb) + '%' : ''}</div></div>`).join(''),
      }, true);
      cls('windRel', rel, ['offshore', 'onshore', 'cross-shore']);
      cls('uvCat', uvc.cls, uvClasses);
      cls('uvMaxCat', uvMaxC.cls, uvClasses);
    });
    SD.on('inland', (d) => fill({ inlandTemp: r0(d.temp), inlandMax: r0(d.max) }));
    SD.on('marine', (m) => {
      const c = m.current;
      const nt = W.nextTides(m, 2);
      const trend = W.tideTrend(m);
      const fmtT = (t) => t ? `${t.type === 'high' ? 'High' : 'Low'} ${SD.fmtTime(t.t)}` : '–';
      fill({
        sst: r1(c.sst), waveH: r1(c.waveH), waveP: r0(c.waveP), swellH: r1(c.swellH), swellP: r0(c.swellP), swellDir: SD.compass(c.swellDir),
        tideNext1: fmtT(nt[0]), tideNext2: fmtT(nt[1]), tideTrend: trend || '',
        tideNext1Type: nt[0] ? (nt[0].type === 'high' ? 'High tide' : 'Low tide') : 'Tide', tideNext1Time: nt[0] ? SD.fmtTime(nt[0].t) : '–',
        tideNext1In: nt[0] ? inText(nt[0].t) : '',
        seaLevel: (c.seaLevel >= 0 ? '+' : '') + r1(c.seaLevel),
      });
      fill({ swellArrow: W.windArrow(c.swellDir), tideChart: (width, height) => W.tideChart(m, { width, height }), tideChartSm: (width, height) => W.tideChart(m, { width, height, before: 2, after: 14 }) }, true);
    });
    SD.on('beachwatch', (b) => {
      fill({ wqForecast: b.pollutionForecast, wqResult: b.latestResult });
      document.querySelectorAll('[data-stale-of="beachwatch"]').forEach((el) => el.classList.remove('optional'));
    });
    const tickClock = () => {
      const now = Date.now();
      fill({ clock: SD.fmtClock(now), date: SD.fmtDate(now) });
    };
    tickClock();
    setInterval(tickClock, 5000);
    let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => ['weather', 'marine'].forEach((k) => SD.state[k] && SD.emit(k)), 300); });
    // tide / wind charts slide with time: redraw every tick from stored data
    SD.onTick(() => { ['weather', 'marine'].forEach((k) => SD.state[k] && SD.emit(k)); });
  };
  function inText(t) {
    const m = Math.round((t - Date.now()) / 60e3);
    if (m < 60) return `in ${m} min`;
    return `in ${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + 'm' : ''}`.trim();
  }

  // ?debug shows a live health panel
  W.healthPanel = function () {
    if (!SD.config.debug) return;
    const el = document.createElement('div');
    el.id = 'health';
    document.body.appendChild(el);
    setInterval(() => {
      const lines = Object.keys(SD.sources).map((k) => `${k.padEnd(10)} ${SD.fmtAge(SD.ageOf(k)).padEnd(12)} fails=${SD.failures(k)}${SD.sources[k].lastError ? ' ' + SD.sources[k].lastError : ''}`);
      SD.camFeeds.forEach((f, i) => lines.push(`cam${i} ${f.current} ` + JSON.stringify(f.health[f.current])));
      const lr = SD.lastReload();
      lines.push(`errors(10m)=${SD.health.recentErrorCount(600e3)} lastReload=${lr ? lr.reason + ' ' + SD.fmtAge(Date.now() - lr.t) : 'none'}`);
      const mem = performance.memory; if (mem) lines.push(`heap ${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB`);
      el.textContent = lines.join('\n');
    }, 2000);
  };
})();
