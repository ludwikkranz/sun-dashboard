/*
 * Surf and kite ratings, 0-10, tuned to the owner. All the numbers to tweak are in PREFS.
 * They rate how much fun it's likely to be, not whether it's safe.
 */
(function () {
  'use strict';
  const SD = window.SD;

  const PREFS = {
    // Owner (29 Dec 2026): catches green waves, likes waist to chest high; put off by chop, size/power and crowds.
    surf: {
      // facing: where the beach looks. offshore: middle of the 90 degree band of winds that blow out to sea there.
      // swell: degrees off "facing" -> share of the swell that gets in. size: wave size compared with Maroubra.
      // strict: a swell from the wrong direction also costs points, however big it is.
      spots: [
        { name: 'Maroubra', cam: 'maroubra_north', facing: SD.config.beachFacing, offshore: SD.config.beachFacing + 180, size: 1, swell: [[60, 1], [90, 0.75], [120, 0.35], [150, 0.15]] },
        // The owner surfs the reef left there: only when Maroubra is really big and the swell lines up with the bay.
        // From the reef the open sea is visible at about 134-156 degrees, mid-bay 110-160 (OpenStreetMap coastline).
        // Surf guides: about 3 ft when Maroubra is 6-10 ft, cleanest in a south-west wind.
        { name: 'Malabar', cam: 'malabar_beach', facing: 145, offshore: 270, size: 0.4, swell: [[12, 1], [30, 0.6], [50, 0.2], [75, 0.05]], strict: true, note: 'reef left' },
      ],
      malabarMargin: 1, malabarMin: 4, malabarFrom: 2.2, // suggested when it's decent, clearly better, and Maroubra's waves are at least this big (m)
      face: [[0.2, 0], [0.5, 0.5], [0.8, 1], [1.3, 1], [1.7, 0.35], [2.2, 0]], // wave face in metres -> 0..1
      period: [[3, 0.6], [6, 0.9], [8, 1], [12, 1], [16, 0.6]],               // seconds: short = weak and messy, long = powerful
      wind: {                                                                   // knots -> 0..1, by direction
        offshore: [[14, 1], [25, 0.55]],
        'cross-shore': [[5, 1], [12, 0.7], [20, 0.4]],
        onshore: [[4, 1], [10, 0.6], [18, 0.2]],
      },
      crowd: [[4, 1], [10, 0.65]],                                              // busy score -> 0..1
    },
    // Owner: rides 18 to 28 kn.
    kite: {
      wind: [[12, 0], [15, 0.4], [18, 1], [28, 1], [32, 0.4], [36, 0]],
      gust: [[1.3, 1], [1.8, 0.5]],                                             // gust / wind
      // facing: direction the beach looks out to, measured from the OpenStreetMap coastline.
      // angle: degrees between the wind and straight onshore -> 0..1
      spots: [
        { name: 'Monterey', area: 'bay', facing: 106, angle: [[75, 1], [90, 0]] },              // the owner's spot: onshore and side-onshore, NE to a straight southerly
        { name: 'Yarra Bay', area: 'bay', facing: 215, angle: [[25, 1], [45, 0.4], [60, 0]] },  // roughly onshore only
        { name: 'Umina', area: 'umina', facing: 148, angle: [[25, 1], [45, 0.4], [60, 0]], minWind: 22 }, // roughly onshore only; the owner drives there for 22 kn or more
      ],
      uminaMargin: 1, // when a closer spot is about as good, stay close
    },
  };
  // Straight-line interpolation through [x, y] points, flat beyond the ends.
  const curve = (pts, x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + ((d - b) * (x - a)) / (c - a); }
    return pts[pts.length - 1][1];
  };
  const angle = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);

  // Height of the breaking wave from the offshore swell (Komar & Gaughan 1972), reduced when the swell comes in at an angle.
  function waveFace(h, period, dir, spot = PREFS.surf.spots[0]) {
    const exposure = curve(spot.swell, angle(dir, spot.facing));
    return spot.size * 0.39 * Math.pow(9.81, 0.2) * Math.pow(period * Math.pow(h * exposure, 2), 0.4);
  }
  const sizeWord = (m) => (m < 0.3 ? 'Flat' : m < 0.6 ? 'Knee high' : m < 1 ? 'Waist high' : m < 1.4 ? 'Chest high' : m < 1.8 ? 'Head high' : 'Overhead');

  // One spot. o: { swellH, swellP, swellDir, wind (kn), windDir, crowd (0-10 or null) }
  function surf(o, spot = PREFS.surf.spots[0]) {
    if ([o.swellH, o.swellP, o.swellDir, o.wind, o.windDir].some((v) => v == null)) return null;
    const p = PREFS.surf, face = waveFace(o.swellH, o.swellP, o.swellDir, spot), off = angle(o.windDir, spot.offshore), rel = off <= 45 ? 'offshore' : off >= 135 ? 'onshore' : 'cross-shore';
    const size = curve(p.face, face), power = curve(p.period, o.swellP), wind = curve(p.wind[rel], o.wind);
    const crowd = o.crowd == null ? 1 : curve(p.crowd, o.crowd);
    const surface = wind > 0.85 ? 'clean' : wind > 0.6 ? 'a bit bumpy' : 'choppy';
    const why = [sizeWord(face), surface];
    if (o.crowd != null && crowd < 0.85) why.push('busy');
    else if (o.swellP > 13) why.push('powerful');
    if (spot.note) why.push(spot.note);
    return { spot: spot.name, score: 10 * size * power * wind * crowd * (spot.strict ? curve(spot.swell, angle(o.swellDir, spot.facing)) : 1), face, why: why.join(', ') };
  }

  // Maroubra, or Malabar when it's clearly the better pick. o.crowd may be { Maroubra: 0-10, Malabar: 0-10 }.
  function surfPick(o) {
    const p = PREFS.surf, [home, other] = p.spots.map((s) => surf(Object.assign({}, o, { crowd: o.crowd && o.crowd[s.name] }), s));
    return other && home.face >= p.malabarFrom && other.score >= p.malabarMin && other.score >= home.score + p.malabarMargin ? other : home;
  }

  // o: { bay: { wind, gust, dir, code }, umina: { ... } }. Rates every spot and returns the best one.
  function kite(o) {
    const p = PREFS.kite, all = [];
    for (const s of p.spots) {
      const w = o[s.area];
      if (!w || w.wind == null || w.dir == null || Math.round(w.wind) < (s.minWind || 0)) continue;
      const storm = w.code >= 95, speed = curve(p.wind, w.wind), dir = curve(s.angle, angle(w.dir, s.facing)), gust = curve(p.gust, (w.gust || w.wind) / Math.max(1, w.wind));
      all.push({ name: s.name, w, storm, speed, dir, gust, score: storm ? 0 : 10 * speed * dir * gust });
    }
    if (!all.length) return null;
    const rank = (x) => x.score - (x.name === 'Umina' ? p.uminaMargin : 0);
    const b = all.reduce((x, y) => (rank(y) > rank(x) ? y : x)), kn = `${Math.round(b.w.wind)} kn ${SD.compass(b.w.dir)}`;
    let why;
    if (b.score > 0) why = `${b.name}, ${kn}${b.gust < 0.8 ? ', gusty' : ''}`;
    else if (b.storm) why = 'Thunderstorms';
    else if (b.speed === 0) why = `${kn}, too ${b.w.wind < 15 ? 'light' : 'strong'}`;
    else why = `${kn}, wrong direction`;
    return { score: b.score, spot: b.score > 0 ? b.name : null, why };
  }

  // Best daylight hour still to come: today's if there is any daylight left, otherwise tomorrow's.
  function best(hours, daily, rate, now) {
    for (const d of daily) {
      if (d.sunset - 3600e3 < now) continue;
      let top = null;
      for (const h of hours) {
        if (h.t < Math.max(now, d.sunrise - 1800e3) || h.t > d.sunset - 1800e3) continue;
        const r = rate(h);
        if (r && (!top || r.score > top.score + 0.25)) top = Object.assign({ t: h.t }, r);
      }
      if (top) return Object.assign(top, { tomorrow: SD.localDateKey(d.t) !== SD.localDateKey(now) });
    }
    return null;
  }
  // Marine and wind forecasts joined by hour, ready for surf().
  function surfHours(marine, weather) {
    const wind = new Map(weather.hourly.map((h) => [h.t, h]));
    return marine.hourly.filter((h) => wind.has(h.t)).map((h) => {
      const w = wind.get(h.t);
      return { t: h.t, swellH: h.swell_wave_height, swellP: h.swell_wave_period, swellDir: h.swell_wave_direction, wind: SD.knots(w.wind_speed_10m), windDir: w.wind_direction_10m, crowd: null };
    });
  }

  // ---------------------------------------------------------------- rain
  // Open-Meteo's hourly rain is the total for the hour BEFORE the timestamp, so 3pm-4pm is stored at 4pm.
  function rainHours(hourly, now, count) {
    const rows = hourly.filter((h) => h.t > now).map((h) => ({ from: h.t - 3600e3, mm: h.precipitation || 0, prob: h.precipitation_probability || 0 }));
    return rows.slice(0, count);
  }
  const wet = (r) => r.mm >= 0.1 && r.prob >= 35;
  // One line for the rest of the day.
  function rainText(hourly, now) {
    const rows = rainHours(hourly, now, 30).filter((r) => SD.localDateKey(Math.max(r.from, now)) === SD.localDateKey(now));
    if (!rows.length) return '';
    const i = rows.findIndex(wet);
    if (i < 0) return Math.max(...rows.map((r) => r.prob)) >= 35 ? 'Slight chance of rain today' : 'No rain expected today';
    if (i > 0) return 'Rain likely from ' + SD.fmtTimeShort(rows[i].from);
    const dry = rows.findIndex((r) => !wet(r));
    return dry < 0 ? 'Rain likely for the rest of today' : 'Rain likely until ' + SD.fmtTimeShort(rows[dry].from);
  }

  // One line for the next 24 hours: when it rains and how much in total.
  function rainSummary(rows) {
    const total = rows.filter(wet).reduce((a, r) => a + r.mm, 0), i = rows.findIndex(wet);
    if (i < 0) { const p = Math.max(...rows.map((r) => r.prob)); return p >= 35 ? 'Mostly dry, slight chance of a shower' : 'Dry for the next 24 hours'; }
    let j = i; while (j + 1 < rows.length && wet(rows[j + 1])) j++;
    const again = rows.slice(j + 1).some(wet), from = i === 0 ? 'now' : SD.fmtTimeShort(rows[i].from), amount = total < 1 ? 'under 1 mm' : `about ${Math.round(total)} mm`;
    return `Rain ${i === 0 ? '' : 'from '}${from} to ${SD.fmtTimeShort(rows[j].from + 3600e3)}${again ? ', then more later' : ''}, ${amount}`;
  }

  SD.rate = { rainSummary, PREFS, surf, surfPick, kite, best, surfHours, waveFace, rainHours, rainText, wet };
})();
