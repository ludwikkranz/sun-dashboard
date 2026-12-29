/*
 * Sun Dashboard core: config, data sources, scheduler, staleness, health and self-healing.
 * No build step, no framework. Every page loads this file and then its own layout script.
 *
 * Contract with the layouts:
 *   SD.on(key, fn)               called with the parsed data whenever a source updates (and once from cache)
 *   [data-age-of="key"]          element text is set to "2 min ago" on every tick
 *   [data-stale-of="key"]        element gets class "stale" / "very-stale" as data ages
 */
(function () {
  'use strict';
  const SD = (window.SD = {});
  const params = new URLSearchParams(location.search);
  const num = (k, d) => (params.has(k) && !isNaN(+params.get(k)) ? +params.get(k) : d);

  // ---------------------------------------------------------------- config
  SD.config = {
    // Maroubra. Open-Meteo snaps to its grid; "nearest" picks the cell ~1.5 km offshore,
    // which matched observed wind best in testing. A second inland cell gives the hot/cold
    // reality a few km back from the water.
    beach: { lat: num('lat', -33.95), lon: num('lon', 151.257) },
    inland: { lat: -33.92, lon: 151.2 },
    kiteWind: { bay: { lat: -33.976, lon: 151.155 }, umina: { lat: -33.535, lon: 151.315 } },
    tz: 'Australia/Sydney',
    // Direction the beach faces (degrees). Maroubra faces roughly ESE.
    // Offshore wind blows FROM the opposite direction (land -> sea).
    beachFacing: num('facing', 105),
    cams: (params.get('cams') || 'maroubra_north,maroubra_south,coogee_beach,malabar_beach,clovelly_east').split(','),
    camRefreshMs: num('camRefresh', 30) * 1000,
    camFrozenAfterMs: 6 * 60 * 1000, // council snapshots update ~every 60 s
    beachwatchUrl: params.get('beachwatch') || 'https://api.beachwatch.nsw.gov.au/public/sites/geojson',
    beachwatchSite: 'Maroubra Beach',
    theme: params.get('theme') || 'auto', // auto | day | night
    nightlyReload: params.get('reload') || '03:30',
    debug: params.has('debug'),
  };

  SD.CAMS = {
    maroubra_north: 'Maroubra North', maroubra_south: 'Maroubra South',
    coogee_beach: 'Coogee', coogee_beach_east: 'Coogee East',
    clovelly_east: 'Clovelly East', clovelly_west: 'Clovelly West',
    malabar_beach: 'Malabar', little_bay: 'Little Bay', yarrabay_beach: 'Yarra Bay',
    Gordons_Bay: "Gordons Bay", Mahon_Pool: 'Mahon Pool',
  };
  SD.camUrl = (id) => `https://randwickcc-thumb.secdn.net/randwickcc-channel/play/${id}/thumbnail.jpg`;

  // ---------------------------------------------------------------- tiny event bus + store
  const listeners = {};
  SD.on = (key, fn) => {
    (listeners[key] = listeners[key] || []).push(fn);
    const s = SD.state[key];
    if (s) safe(() => fn(s.data, s));
  };
  SD.emit = (key) => {
    const s = SD.state[key];
    (listeners[key] || []).forEach((fn) => safe(() => fn(s.data, s)));
  };
  SD.state = {}; // key -> { data, t (ms fetched), fromCache }

  const LS = 'sd:v1:';
  function persist(key, entry) {
    try { localStorage.setItem(LS + key, JSON.stringify({ data: entry.data, t: entry.t })); } catch (e) { /* quota/private mode */ }
  }
  function restore(key) {
    try {
      const raw = localStorage.getItem(LS + key);
      if (!raw) return null;
      const v = JSON.parse(raw);
      return v && v.t ? { data: v.data, t: v.t, fromCache: true } : null;
    } catch (e) { return null; }
  }

  function safe(fn) {
    try { return fn(); } catch (e) { SD.health.error(e); }
  }

  // ---------------------------------------------------------------- health / logging
  SD.health = {
    errors: [],
    error(e, where) {
      const msg = (where ? where + ': ' : '') + (e && e.message ? e.message : String(e));
      this.errors.push({ t: Date.now(), msg });
      if (this.errors.length > 100) this.errors.shift();
      if (SD.config.debug) console.warn('[SD]', msg);
    },
    recentErrorCount(ms) { const since = Date.now() - ms; return this.errors.filter((x) => x.t > since).length; },
  };
  window.addEventListener('error', (e) => SD.health.error(e.error || e.message, 'window'));
  window.addEventListener('unhandledrejection', (e) => SD.health.error(e.reason, 'promise'));

  // ---------------------------------------------------------------- fetch helpers
  SD.fetchWithTimeout = async function (url, opts = {}, timeoutMs = 20000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, Object.assign({ cache: 'no-store', signal: ctl.signal }, opts));
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
      return res;
    } finally { clearTimeout(timer); }
  };
  SD.fetchJSON = async (url, t) => (await SD.fetchWithTimeout(url, {}, t)).json();

  // ---------------------------------------------------------------- sources
  const OM = 'https://api.open-meteo.com/v1/forecast';
  const OMM = 'https://marine-api.open-meteo.com/v1/marine';
  const q = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

  SD.sources = {
    weather: {
      label: 'Weather', interval: 10 * 60e3, staleAfter: 35 * 60e3, veryStaleAfter: 3 * 3600e3,
      async fetch() {
        const c = SD.config;
        const url = OM + '?' + q({
          latitude: c.beach.lat, longitude: c.beach.lon, cell_selection: 'nearest', timezone: c.tz, timeformat: 'unixtime',
          wind_speed_unit: 'kmh', past_days: 1, forecast_days: 3,
          current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,cloud_cover',
          hourly: 'temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day',
          daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant',
        });
        return parseWeather(await SD.fetchJSON(url));
      },
    },
    inland: {
      label: 'Inland temp', interval: 15 * 60e3, staleAfter: 45 * 60e3, veryStaleAfter: 3 * 3600e3,
      async fetch() {
        const c = SD.config;
        const url = OM + '?' + q({ latitude: c.inland.lat, longitude: c.inland.lon, cell_selection: 'land', timezone: c.tz, timeformat: 'unixtime', current: 'temperature_2m,apparent_temperature,weather_code', daily: 'temperature_2m_max', forecast_days: 1 });
        const d = await SD.fetchJSON(url);
        return { temp: d.current.temperature_2m, feels: d.current.apparent_temperature, max: d.daily.temperature_2m_max[0], code: d.current.weather_code, modelTime: d.current.time * 1000 };
      },
    },
    marine: {
      label: 'Marine', interval: 30 * 60e3, staleAfter: 90 * 60e3, veryStaleAfter: 6 * 3600e3,
      async fetch() {
        const c = SD.config;
        const url = OMM + '?' + q({
          latitude: c.beach.lat, longitude: c.beach.lon + 0.015, cell_selection: 'sea', timezone: c.tz, timeformat: 'unixtime',
          past_days: 1, forecast_days: 3,
          current: 'wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature,sea_level_height_msl',
          hourly: 'wave_height,swell_wave_height,swell_wave_period,swell_wave_direction,sea_level_height_msl,sea_surface_temperature',
        });
        return parseMarine(await SD.fetchJSON(url));
      },
    },
    radar: {
      label: 'Radar', interval: 5 * 60e3, staleAfter: 30 * 60e3, veryStaleAfter: 2 * 3600e3,
      // Radar freshness is about the newest frame, not about when we asked.
      dataTime: (d) => d.frames.length ? d.frames[d.frames.length - 1].time * 1000 : 0,
      async fetch() {
        const d = await SD.fetchJSON('https://api.rainviewer.com/public/weather-maps.json');
        return { host: d.host, frames: (d.radar && d.radar.past || []).slice(-7) };
      },
    },
    // Wind at the kite spots. Sea cells matter: the nearest land cell reads far lighter and gustier.
    // Monterey and Yarra Bay fall in the same Botany Bay cell; Umina has its own.
    kite: {
      label: 'Kite wind', interval: 15 * 60e3, staleAfter: 45 * 60e3, veryStaleAfter: 3 * 3600e3,
      async fetch() {
        const c = SD.config, areas = Object.keys(c.kiteWind), at = Object.values(c.kiteWind), v = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code';
        const d = await SD.fetchJSON(OM + '?' + q({ latitude: at.map((a) => a.lat).join(), longitude: at.map((a) => a.lon).join(), cell_selection: 'sea', timezone: c.tz, timeformat: 'unixtime', wind_speed_unit: 'kn', forecast_days: 2, current: v, hourly: v }));
        if (!Array.isArray(d) || d.length !== areas.length) throw new Error('unexpected kite wind');
        const pick = (h, i) => ({ wind: h.wind_speed_10m[i], gust: h.wind_gusts_10m[i], dir: h.wind_direction_10m[i], code: h.weather_code[i] });
        const all = (fn) => Object.fromEntries(areas.map((a, k) => [a, fn(d[k])]));
        return {
          current: all((x) => pick(Object.fromEntries(Object.entries(x.current).map(([k, y]) => [k, [y]])), 0)),
          hourly: d[0].hourly.time.map((t, i) => Object.assign({ t: t * 1000 }, all((x) => pick(x.hourly, i)))),
        };
      },
    },
    // Forecast rain on a grid around Sydney, for the "+30 min" radar frames (RainViewer no longer offers a forecast).
    // Each grid point counts as one API call, so this only runs while the radar is on screen (see SD.sources.raingrid.active).
    raingrid: {
      label: 'Rain forecast map', interval: 30 * 60e3, staleAfter: 75 * 60e3, veryStaleAfter: 3 * 3600e3, active: () => false,
      async fetch() {
        const c = SD.config, n = 8, step = 0.3, lat = [], lon = [];
        const top = c.beach.lat + (step * (n - 1)) / 2, left = c.beach.lon - (step * (n - 1)) / 2;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { lat.push((top - y * step).toFixed(3)); lon.push((left + x * step).toFixed(3)); }
        const d = await SD.fetchJSON(`${OM}?latitude=${lat}&longitude=${lon}&minutely_15=precipitation&forecast_minutely_15=13&timeformat=unixtime`);
        if (!Array.isArray(d) || d.length !== n * n) throw new Error('unexpected rain grid');
        return { n, step, top, left, times: d[0].minutely_15.time.map((t) => t * 1000), mm: d.map((p) => p.minutely_15.precipitation) };
      },
    },
    beachwatch: {
      label: 'Water quality', interval: 60 * 60e3, staleAfter: 26 * 3600e3, veryStaleAfter: 72 * 3600e3, optional: true,
      async fetch() {
        const d = await SD.fetchJSON(SD.config.beachwatchUrl, 30000);
        const f = d.features.find((x) => x.properties.siteName === SD.config.beachwatchSite);
        if (!f) throw new Error('site not found');
        return f.properties;
      },
    },
  };

  // ---------------------------------------------------------------- parsing
  function zipHourly(h) {
    return h.time.map((t, i) => {
      const o = { t: t * 1000 };
      for (const k in h) if (k !== 'time') o[k] = h[k][i];
      return o;
    });
  }
  function parseWeather(d) {
    const cur = d.current;
    const daily = d.daily.time.map((t, i) => ({
      t: t * 1000,
      code: d.daily.weather_code[i], max: d.daily.temperature_2m_max[i], min: d.daily.temperature_2m_min[i],
      sunrise: d.daily.sunrise[i] * 1000, sunset: d.daily.sunset[i] * 1000, uvMax: d.daily.uv_index_max[i],
      rain: d.daily.precipitation_sum[i], rainProb: d.daily.precipitation_probability_max[i],
      windMax: d.daily.wind_speed_10m_max[i], gustMax: d.daily.wind_gusts_10m_max[i], windDir: d.daily.wind_direction_10m_dominant[i],
    }));
    return {
      modelTime: cur.time * 1000,
      cellLat: d.latitude, cellLon: d.longitude,
      current: {
        temp: cur.temperature_2m, feels: cur.apparent_temperature, rh: cur.relative_humidity_2m, code: cur.weather_code,
        isDay: cur.is_day, precip: cur.precipitation, wind: cur.wind_speed_10m, windDir: cur.wind_direction_10m,
        gust: cur.wind_gusts_10m, uv: cur.uv_index, cloud: cur.cloud_cover,
      },
      hourly: zipHourly(d.hourly),
      daily,
    };
  }
  function parseMarine(d) {
    const cur = d.current;
    const hourly = zipHourly(d.hourly);
    return {
      modelTime: cur.time * 1000,
      current: {
        waveH: cur.wave_height, waveP: cur.wave_period, waveDir: cur.wave_direction,
        swellH: cur.swell_wave_height, swellP: cur.swell_wave_period, swellDir: cur.swell_wave_direction,
        sst: cur.sea_surface_temperature, seaLevel: cur.sea_level_height_msl,
      },
      hourly,
      tides: findTides(hourly),
    };
  }
  // High/low tide from the hourly sea-level series: local extrema refined with a parabola.
  function findTides(hourly) {
    const out = [];
    for (let i = 1; i < hourly.length - 1; i++) {
      const a = hourly[i - 1].sea_level_height_msl, b = hourly[i].sea_level_height_msl, c = hourly[i + 1].sea_level_height_msl;
      if (a == null || b == null || c == null) continue;
      const isHigh = b > a && b >= c, isLow = b < a && b <= c;
      if (!isHigh && !isLow) continue;
      const denom = a - 2 * b + c;
      const off = denom === 0 ? 0 : (0.5 * (a - c)) / denom; // in hours, -0.5..0.5
      const h = b - 0.25 * (a - c) * off;
      out.push({ t: hourly[i].t + off * 3600e3, h, type: isHigh ? 'high' : 'low' });
    }
    return out;
  }
  SD._test = { findTides, parseWeather, parseMarine };

  // ---------------------------------------------------------------- scheduler with backoff
  const timers = {};
  const fails = {};
  async function runSource(key) {
    const src = SD.sources[key];
    clearTimeout(timers[key]);
    if (src.running) return;
    if (src.active && !src.active()) { timers[key] = setTimeout(() => runSource(key), 60e3); return; }
    src.running = true;
    try {
      const data = await src.fetch();
      const entry = { data, t: Date.now(), fromCache: false };
      SD.state[key] = entry;
      fails[key] = 0;
      src.lastError = null;
      persist(key, entry);
      SD.emit(key);
      SD.updateAges();
      timers[key] = setTimeout(() => runSource(key), src.interval);
    } catch (e) {
      fails[key] = (fails[key] || 0) + 1;
      src.lastError = e.message || String(e);
      SD.health.error(e, key);
      // 15 s, 30 s, 60 s ... capped at the normal interval (or 10 min for slow sources), with jitter.
      const cap = Math.min(src.interval, 10 * 60e3);
      const delay = Math.min(cap, 15e3 * 2 ** (fails[key] - 1)) * (0.8 + Math.random() * 0.4);
      timers[key] = setTimeout(() => runSource(key), delay);
      SD.updateAges();
    } finally {
      src.running = false;
    }
  }
  SD.refresh = (key) => (key ? runSource(key) : Object.keys(SD.sources).forEach(runSource));
  SD.failures = (key) => fails[key] || 0;

  let started = [];
  SD.start = function (keys) {
    keys = started = keys || Object.keys(SD.sources);
    keys.forEach((k) => {
      const cached = restore(k);
      if (cached) { SD.state[k] = cached; SD.emit(k); }
    });
    keys.forEach((k, i) => setTimeout(() => runSource(k), i * 400)); // stagger
    SD.updateAges();
  };

  // Back online / screen shown again: refresh anything older than its interval right away.
  function refreshOverdue() {
    started.forEach((k) => {
      const s = SD.state[k];
      if (!s || Date.now() - s.t > SD.sources[k].interval || fails[k]) runSource(k);
    });
  }
  window.addEventListener('online', () => { SD.health.error('network back online', 'net'); refreshOverdue(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshOverdue(); });

  // ---------------------------------------------------------------- ages & staleness
  SD.ageOf = (key) => {
    const s = SD.state[key];
    if (!s) return Infinity;
    const src = SD.sources[key];
    const t = src && src.dataTime ? src.dataTime(s.data) : s.t;
    return Date.now() - t;
  };
  SD.fmtAge = (ms) => {
    if (!isFinite(ms)) return 'no data yet';
    const m = Math.round(ms / 60e3);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60);
    if (h < 48) return `${h} h ${m % 60 ? (m % 60) + ' min ' : ''}ago`;
    return `${Math.floor(h / 24)} days ago`;
  };
  SD.updateAges = function () {
    document.querySelectorAll('[data-age-of]').forEach((el) => {
      const k = el.getAttribute('data-age-of');
      const age = SD.ageOf(k);
      const src = SD.sources[k];
      let txt = SD.fmtAge(age);
      if (fails[k] && src && src.lastError) txt += ' · retrying';
      if (el.textContent !== txt) el.textContent = txt;
    });
    document.querySelectorAll('[data-stale-of]').forEach((el) => {
      const k = el.getAttribute('data-stale-of');
      const src = SD.sources[k];
      if (!src) return;
      const age = SD.ageOf(k);
      el.classList.toggle('stale', age > src.staleAfter && age <= src.veryStaleAfter);
      el.classList.toggle('very-stale', age > src.veryStaleAfter);
      el.classList.toggle('no-data', !isFinite(age));
    });
  };

  // ---------------------------------------------------------------- formatting
  const fmtCache = {};
  const fmt = (opts) => {
    const k = JSON.stringify(opts);
    return (fmtCache[k] = fmtCache[k] || new Intl.DateTimeFormat('en-AU', Object.assign({ timeZone: SD.config.tz }, opts)));
  };
  SD.fmtTime = (t) => fmt({ hour: 'numeric', minute: '2-digit', hour12: true }).format(t).replace(/\s/g, '').replace(/([ap])m/i, (m, x) => x.toLowerCase() + 'm');
  SD.fmtTimeShort = (t) => SD.fmtTime(t).replace(':00', '');
  SD.fmtHour = (t) => fmt({ hour: 'numeric', hour12: true }).format(t).replace(/\s?([ap])m/i, (m, x) => x.toLowerCase());
  SD.fmtClock = (t) => fmt({ hour: 'numeric', minute: '2-digit', hour12: false }).format(t);
  SD.fmtDate = (t) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(t);
  SD.fmtDay = (t) => fmt({ weekday: 'short' }).format(t);
  SD.localHM = (t) => { const [h, m] = fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).format(t).split(':').map(Number); return (h % 24) * 60 + m; };
  SD.localDateKey = (t) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

  SD.compass = (deg) => {
    if (deg == null) return '–';
    const pts = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return pts[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
  };
  SD.knots = (kmh) => kmh / 1.852;
  // Wind relative to the beach. Offshore = blowing from land to sea = smooth surf, less sand blast.
  SD.windRelation = (fromDeg) => {
    const offshoreFrom = (SD.config.beachFacing + 180) % 360;
    let diff = Math.abs(((fromDeg - offshoreFrom) % 360 + 540) % 360 - 180);
    if (diff <= 45) return 'offshore';
    if (diff >= 135) return 'onshore';
    return 'cross-shore';
  };
  SD.uvCategory = (uv) => {
    if (uv == null) return { label: '–', cls: 'uv-none' };
    if (uv < 3) return { label: 'Low', cls: 'uv-low' };
    if (uv < 6) return { label: 'Moderate', cls: 'uv-mod' };
    if (uv < 8) return { label: 'High', cls: 'uv-high' };
    if (uv < 11) return { label: 'Very high', cls: 'uv-vhigh' };
    return { label: 'Extreme', cls: 'uv-ext' };
  };
  // Sun-protection window (UV >= 3) for a given day, like the BOM "sun protection times".
  SD.sunProtection = (hourly, dayKey) => {
    const hrs = hourly.filter((h) => SD.localDateKey(h.t) === dayKey && h.uv_index >= 3);
    if (!hrs.length) return null;
    return { from: hrs[0].t, to: hrs[hrs.length - 1].t + 3600e3 };
  };

  const WMO = {
    0: ['Clear', 'clear'], 1: ['Mostly clear', 'clear'], 2: ['Partly cloudy', 'partly'], 3: ['Overcast', 'cloud'],
    45: ['Fog', 'fog'], 48: ['Fog', 'fog'],
    51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Heavy drizzle', 'drizzle'], 56: ['Freezing drizzle', 'drizzle'], 57: ['Freezing drizzle', 'drizzle'],
    61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
    71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
    80: ['Showers', 'showers'], 81: ['Showers', 'showers'], 82: ['Heavy showers', 'showers'], 85: ['Snow showers', 'snow'], 86: ['Snow showers', 'snow'],
    95: ['Thunderstorm', 'storm'], 96: ['Storm, hail', 'storm'], 99: ['Storm, hail', 'storm'],
  };
  SD.weatherText = (code) => (WMO[code] || ['–'])[0];
  // The sea-side cell sometimes reports fog on a sunny beach (seen 29 Dec 2026), so conditions come from the land cell.
  SD.conditionCode = (w, inland) => {
    if (inland && inland.code != null) return inland.code;
    const { code, cloud } = w.current;
    return code === 45 || code === 48 ? (cloud > 80 ? 3 : cloud > 40 ? 2 : 1) : code;
  };
  SD.weatherKind = (code) => (WMO[code] || [null, 'cloud'])[1];

  // ---------------------------------------------------------------- theme (day / night)
  SD.isNight = function () {
    const mode = SD.config.theme;
    if (mode === 'night') return true;
    if (mode === 'day') return false;
    const now = Date.now();
    const w = SD.state.weather && SD.state.weather.data;
    const today = w && w.daily.find((d) => SD.localDateKey(d.t) === SD.localDateKey(now));
    if (today) return now < today.sunrise - 20 * 60e3 || now > today.sunset + 30 * 60e3;
    const m = SD.localHM(now);
    return m < 6 * 60 || m > 20 * 60;
  };
  function applyTheme() {
    const night = SD.isNight();
    const want = night ? 'night' : 'day';
    if (document.documentElement.dataset.theme !== want) {
      document.documentElement.dataset.theme = want;
      (listeners['theme'] || []).forEach((fn) => safe(() => fn(want)));
    }
  }
  SD.onTheme = (fn) => { (listeners['theme'] = listeners['theme'] || []).push(fn); };

  // ---------------------------------------------------------------- burn-in protection
  // Moves the whole layout by a few pixels every few minutes. Invisible from across the room.
  let shiftStep = 0;
  function burnInShift() {
    const path = [[0, 0], [2, 1], [3, 3], [1, 4], [-1, 3], [-2, 1], [-1, -1], [1, -2]];
    const [x, y] = path[shiftStep++ % path.length];
    document.documentElement.style.setProperty('--shift-x', x + 'px');
    document.documentElement.style.setProperty('--shift-y', y + 'px');
  }

  // ---------------------------------------------------------------- wake lock
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && !document.hidden && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { /* not allowed without a gesture on some browsers; kiosk apps handle this instead */ }
  }
  document.addEventListener('visibilitychange', keepAwake);

  // ---------------------------------------------------------------- self-healing reloads
  const bootTime = Date.now();
  let lastReloadCheckDay = SD.localDateKey(bootTime);
  function canReload() { return navigator.onLine !== false; }
  function reload(reason) {
    try { localStorage.setItem(LS + 'lastReload', JSON.stringify({ t: Date.now(), reason })); } catch (e) {}
    location.reload();
  }
  function healthCheck() {
    const now = Date.now();
    // 1. Nightly reload, once per day, after the configured time, only when online.
    const [rh, rm] = SD.config.nightlyReload.split(':').map(Number);
    const dayKey = SD.localDateKey(now);
    if (dayKey !== lastReloadCheckDay && SD.localHM(now) >= rh * 60 + rm && now - bootTime > 3600e3 && canReload()) {
      return reload('nightly');
    }
    // 2. Error storm (something is badly wrong): reload, at most every 30 min.
    if (SD.health.recentErrorCount(10 * 60e3) > 60 && now - bootTime > 30 * 60e3 && canReload()) return reload('error-storm');
    // 3. Memory creep (Chrome-only API).
    const mem = performance && performance.memory;
    if (mem && mem.usedJSHeapSize > 0.7 * mem.jsHeapSizeLimit && canReload()) return reload('memory');
    // 4. Everything stale for a long time despite being "online": hard reset.
    const keys = ['weather', 'marine'];
    if (keys.every((k) => SD.ageOf(k) > 2 * 3600e3) && now - bootTime > 2 * 3600e3 && canReload()) return reload('all-stale');
  }
  SD.lastReload = () => { try { return JSON.parse(localStorage.getItem(LS + 'lastReload')); } catch (e) { return null; } };

  // ---------------------------------------------------------------- clock + tick
  SD.tickListeners = [];
  SD.onTick = (fn) => SD.tickListeners.push(fn);
  function tick() {
    safe(SD.updateAges);
    safe(applyTheme);
    SD.tickListeners.forEach((fn) => safe(fn));
  }

  SD.boot = function (opts = {}) {
    applyTheme();
    burnInShift();
    keepAwake();
    SD.start(opts.sources);
    tick();
    setInterval(tick, 15e3);
    setInterval(burnInShift, 3 * 60e3);
    setInterval(healthCheck, 60e3);
    document.addEventListener('click', keepAwake, { once: true });
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !params.has('nosw')) {
      navigator.serviceWorker.register('sw.js').catch((e) => SD.health.error(e, 'sw'));
    }
  };
})();
