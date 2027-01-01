# Maroubra kitchen dashboard

A static web page that runs 24/7 on a screen in the kitchen. It shows live beach cams, weather, wind, UV, rain radar, tide, swell and water temperature for Maroubra. There's no server, no build step and no API keys. Host the folder anywhere (for example GitHub Pages) and open it in a kiosk browser.

| | Layout | Best for |
|---|---|---|
| [`a.html`](a.html) | **Cam Hero**: big live cam with a column of numbers beside it, plus a wind forecast and radar | When the beach view is the point |
| [`b.html`](b.html) | **Data Wall**: four huge numbers, wind and tide charts, two cams, radar | Reading from across the room |
| [`c.html`](c.html) | **Version C** ⭐ (owner's pick): one cam at a time with arrows and zoom (Maroubra North, Maroubra South, Malabar, Little Bay, Yarra Bay), the rain radar below as you scroll, 0-10 ratings for crowds, surf and kiting, plus temperature, wind in **knots**, UV and sea | The everyday screen |

`index.html` links to all three. Screenshots are in `docs/screenshots/`.

## Run it

**On a phone or tablet without hosting:** use the single-file build, `dist/maroubra.html` (Version C with everything inlined). Download it and open it from your Files app or downloads. Rebuild it after changes with `node tools/build-standalone.js`. Opening plain `c.html` from a Files app won't work, because Android can't load the `css/` and `js/` files next to it.


```bash
python3 -m http.server 8000     # then open http://localhost:8000/
```

URL options are `?theme=day|night|auto`, `?reload=03:30` and `?debug` (health panel). `?cams=maroubra_north,little_bay,...` sets the cams. Version C also has `?rotate=60`, which moves to the next picture by itself every N seconds (off by default).

In Version C:
- Change picture with the on-screen arrows, a swipe or the arrow keys. The choice is remembered across reloads.
- Zoom with the + and − buttons or two fingers; drag to look around when zoomed in.
- If the cam on screen dies, it shows the next working one, then returns when yours recovers.
- The cam on screen refreshes every 30 s, the others every 5 min.

Claude artifact pages can't request outside hosts, so the live dashboard can't run as an artifact.

## Ratings (Version C)

The ratings are about fun, **not safety**. The numbers to tweak are in `PREFS` in `js/ratings.js`.

- **Busy (0-10)** is measured from the cam pictures in the browser (`js/crowd.js`): how much of the sand is covered by people, towels, tents and shade. It isn't a head count, and it doesn't see people in the water.
  - The scale starts from one real day (29 Dec 2026, a hot holiday afternoon). After 14 days each cam's own quiet and busy days take over, using up to 400 days of history. The history is stored per device.
  - Weak spots: long evening shadows, seaweed, wet sand and rain on the lens. A cam that gets moved needs its sand outline redrawn.
- **Surf for you** rates Maroubra for someone catching green waves who likes waist to chest high: wave size x swell period x wind x crowd. Wave size is estimated from the offshore swell (Komar-Gaughan formula). It switches to **Malabar** (the reef left) when Maroubra's waves are about 2.2 m or bigger and Malabar scores at least 4 and beats it by a point. The swell has to line up with the bay: full marks at about 133-157°, fading out quickly either side, from the angles at which the reef can see the open ocean on the OpenStreetMap coastline. Its waves are treated as 40% of Maroubra's, from a surf guide, not a measurement. "Best today" is the best daylight hour left and ignores crowds, because those can't be forecast.
- **Kiting** picks the best of three spots for 18-28 kn: wind speed x direction x gustiness.
  - **Monterey** (186 The Grand Parade, faces 106°): the owner's spot, good onshore and side-onshore.
  - **Yarra Bay** (faces about 215°) and **Umina** (faces about 148°): roughly onshore only. Umina is a drive, so it's only suggested at 22 kn or more, and when it beats the closer spots by a point.
  - Directions were measured from the OpenStreetMap coastline. Spots4Kite lists kitesurfing as banned at Yarra Bay by Randwick Council; the council's own page doesn't mention it, so check.

## Radar (Version C, below the first screen)

It uses the Bureau of Meteorology's radar colours on a light map, but **the data is RainViewer's**, because BOM's terms don't allow reusing its feed. RainViewer's tiles come in one colour scheme, so `js/radar.js` converts each pixel back to rain intensity with RainViewer's published table. It blends intensity between pixels at the zoom on screen and then colours it, so zooming in shows smooth shapes. Smooth isn't sharper: the free data still stops at about 500 m per pixel. The palette and thresholds are from general knowledge of BOM's radar legend, not from a BOM specification. It plays by itself, pauses when you tap a time, and starts again after 5 minutes. It only runs while it's on screen.

**After "Now" the map shows STOMPS**, our own forecast: the chance of rain (0.6 mm an hour or more) up to 2 hours ahead, in blue, within 140 km of the beach. `js/stomps.js` runs two small neural nets in the browser, in a background worker, each time a new radar picture arrives while the radar is on screen. It downloads 3.3 MB once. If it can't run, or fails, the map goes back to the newest picture carried along its motion (`js/nowcast.js`), labelled "forecast" instead of "chance of rain". That is also what the single-file build shows, because a file opened from a phone can't start a worker. How it scores: [research/rain/bench](research/rain/bench/README.md#on-the-dashboard).

The nets are compiled from `tools/stomps/net.c` (`sh tools/stomps/build.sh`), with the trained weights written by `tools/stomps/export.py`. After changing either, raise `VERSION` in `js/stomps.js`, or browsers keep the old files.

## Data sources (verified 3 Dec 2026)

| What | Source | Key? | CORS | Refresh | Notes |
|---|---|---|---|---|---|
| Weather, wind, UV, sun times | Open-Meteo forecast | no | ✅ `*` | 10 min | See "temperature caveat" below |
| Inland temperature, conditions | Open-Meteo (land cell ~8 km inland) | no | ✅ | 15 min | The sea cell reported fog on a sunny beach, so the conditions label uses land |
| Kite wind (Botany Bay, Umina) | Open-Meteo (sea cell) | no | ✅ | 15 min | The nearest land cell reads far lighter and gustier |
| Swell, waves, water temp, tide | Open-Meteo Marine | no | ✅ | 30 min | Tide comes from the model's sea level, not BOM tide tables |
| Rain radar (last hour) | RainViewer | no | ✅ | 5 min | Free tier stops at **zoom 7**, so the map is upscaled |
| Basemap | Esri gray canvas | no | n/a (img) | | CARTO now needs an API key |
| Cams | Randwick Council snapshots (`randwickcc-thumb.secdn.net`) | no | ✅ `*` | 30 s poll | 1280×720 JPEG, updates about every 60 s |

Investigated and **not used**:
- **Council HLS video.** The `.m3u8` stream returns 403 outside the council's own site. I didn't try to get around that. The snapshots are public and CORS-open, so the dashboard uses those. They're an image a minute, not smooth video.
- **BOM API** (`api.weather.bom.gov.au`). It works and sends CORS headers, but every response says *"You must not use, copy or share it."* So it's left out.
- **ARPANSA live UV.** TLS failed from the test environment and there's no CORS header, so it would need a proxy. Open-Meteo's modelled UV is used instead.
- **NSW Beachwatch** water quality / pollution forecast. Useful data, including Maroubra, but **no CORS header**. It's wired into the code (`beachwatch` source) but needs a small proxy, so it's switched off for now.
- **YouTube.** No 24/7 Maroubra stream exists.

### Temperature caveat (read this one)
Weather models disagree a lot right at the coast. When I checked at 4:45 pm on 3 Dec:
- The Open-Meteo **sea-side** cell (1.5 km offshore) said **24.6 °C, NE 38 km/h**.
- The **land** cell (Mascot) said **35.4 °C, 9 km/h**.
- BOM's observation at Sydney Airport said **32.1 °C, NE 39 km/h**.

The dashboard uses the sea-side cell, labelled "Beach", because its wind matched the real observation. It also shows the inland temperature next to it. On hot sea-breeze days the real beach is probably somewhere in between.

## Reliability (the hard requirement)

- **Each source** has its own refresh interval, a 20 s timeout, and exponential backoff with jitter on failure (15 s → 30 s → … capped).
- **Staleness.** Every card shows "updated N min ago". Values fade and get a **STALE** badge, then **OLD DATA**. The last known value stays visible and is never blanked.
- **Recovery.** Sources refresh straight away when the network comes back (`online`) or the screen wakes (`visibilitychange`).
- **Offline reload.** The last good data is kept in `localStorage` and a service worker caches the app shell. A reload during an outage still shows the dashboard, clearly marked stale.
- **Cams:**
  - A cam is treated as frozen if its `Last-Modified` stops advancing for 6 min.
  - After 3 failures or a freeze it fails over to the next cam.
  - It returns to the preferred cam once that recovers.
  - If every cam is down it backs off to about 1 request every 5 min.
  - Object URLs are released, so there's no image memory leak.
- **Self-healing reloads:**
  - Nightly at 03:30, and only while online.
  - On an error storm.
  - On heap pressure.
  - If everything has been stale for 2 h.
  - Plus a 25 h `<meta refresh>` in case JavaScript dies completely.
- **Screen care:**
  - A 1–4 px burn-in shift every 3 min.
  - An automatic night theme (dim, black, cams at 55 %) from sunset + 30 min to sunrise − 20 min.
  - The Wake Lock API where it's allowed.

### Self-test
```bash
node tests/run.js            # all checks, 10 min or more (simulates hours with a fake clock)
node tests/run.js --only cam # a subset
node tests/run.js --live     # screenshots against the real APIs
tests/record-fixtures.sh     # refresh the recorded API responses
```
The suite covers:
- All 3 layouts in day and night, at tablet, iPad and phone sizes: no overflow, no clipped text, no JS errors.
- A 4 h weather outage: values go stale, then old, retries back off, and it recovers by itself.
- An `online` event triggers a refresh.
- Reload while offline still shows cached data.
- A dead cam fails over, then returns to the preferred cam.
- A frozen cam fails over.
- With all cams down it shows a clear status and backs off.
- A 12 h run has no DOM, image or map-layer growth.
- The nightly reload fires exactly once.
- Night mode switches on after sunset.
- Unit checks: tide extrema, offshore/onshore logic and UV bands.

## Known limitations
- The cams are snapshots (about 1 per minute), not video. That's limited by the council's stream restrictions.
- The rain map after "Now" moves the current rain along; it can't predict showers forming, growing or dying. In a check on real pictures from seven rainy regions, it beat leaving the rain still in all seven at 30 minutes and in four at 60, and 90 was close to a guess. Later frames are drawn paler for that reason.
- Radar is coarse at street level (RainViewer free tier, zoom 7). It's fine for "is rain coming", not for "is it raining on my street".
- Tide times come from a global ocean model. Expect them to be close to the BOM tide tables but not exact. Spot-check them against the BOM Botany Bay tide times for a week.
- UV is forecast, not measured.
- Open-Meteo's free tier is for non-commercial use, which this is.

## Device (next step, not decided yet)
This is still to come, per the brief. Things to check during testing:
- **Phone-sized screens are too small** at kitchen distance (see `docs/screenshots/a-day-phone.png`). Aim for 10" or larger.
- **Android tablet + Fully Kiosk Browser** handles auto-start, kiosk lock, screen-on and scheduled dimming. A charge limiter (some Samsungs cap at 85 %) is worth having for 24/7 power.
- **iPad + Guided Access** works but can't auto-start after a reboot or power cut.
