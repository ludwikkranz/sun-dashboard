# Maroubra kitchen dashboard

A static web page that runs 24/7 on a screen in the kitchen. It shows live beach cams, weather, wind, UV, rain radar, tide, swell and water temperature for Maroubra. There's no server, no build step and no API keys. Host the folder anywhere (for example GitHub Pages) and open it in a kiosk browser.

| | Layout | Best for |
|---|---|---|
| [`a.html`](a.html) | **Cam Hero**: big live cam with a column of numbers beside it, plus a wind forecast and radar | When the beach view is the point |
| [`b.html`](b.html) | **Data Wall**: four huge numbers, wind and tide charts, two cams, radar | Reading from across the room |
| [`c.html`](c.html) | **Ambient** ⭐ (owner's pick): Maroubra North and South fill the screen, with a clock, beach temp, wind in **knots** with a direction arrow, UV and sea overlaid. `?view=split` (default) shows the cams side by side; `?view=swipe` shows one at a time, switched by swiping, tapping the dots or the arrow keys | The everyday screen |

`index.html` links to all three. Screenshots are in `docs/screenshots/`.

## Run it

**On a phone or tablet without hosting:** use the single-file build, `dist/maroubra.html` (Version C with everything inlined). Download it and open it from your Files app or downloads. Rebuild it after changes with `node tools/build-standalone.js`. Opening plain `c.html` from a Files app won't work, because Android can't load the `css/` and `js/` files next to it.


```bash
python3 -m http.server 8000     # then open http://localhost:8000/
```

URL options are `?theme=day|night|auto`, `?reload=03:30` and `?debug` (health panel). For A and B there's also `?cams=maroubra_north,maroubra_south,...`. Version C has these:
- `?view=split|swipe` switches between side by side and one cam at a time.
- `?rotate=60` makes swipe view flip cams by itself every N seconds. It's off by default.
- `?cams=coogee_beach,malabar_beach` sets the backup beaches.

In swipe view:
- The cam you pick is remembered across reloads.
- If the cam on screen dies, it switches to the other Maroubra cam by itself.
- In split view, a dead cam is replaced by a backup beach labelled "(backup)", never by a duplicate of the other Maroubra cam.

**Preview for a Claude artifact:** `node tools/build-preview.js` records the live page into `dist/preview.html`, a snapshot with the clock frozen and a "Not live" banner. Artifact pages can't request outside hosts, so a **live** dashboard can't run there. Use `dist/maroubra.html` or real hosting for that.

## Data sources (verified 3 Dec 2026)

| What | Source | Key? | CORS | Refresh | Notes |
|---|---|---|---|---|---|
| Weather, wind, UV, sun times | Open-Meteo forecast | no | ✅ `*` | 10 min | See "temperature caveat" below |
| Inland temperature | Open-Meteo (land cell ~8 km inland) | no | ✅ | 15 min | |
| Swell, waves, water temp, tide | Open-Meteo Marine | no | ✅ | 30 min | Tide comes from the model's sea level, not BOM tide tables |
| Rain radar | RainViewer | no | ✅ | 5 min | Free tier stops at **zoom 7**, so the map is upscaled |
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
node tests/run.js            # 22 checks, about 15 min (simulates hours with a fake clock)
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
- Radar is coarse at street level (RainViewer free tier, zoom 7). It's fine for "is rain coming", not for "is it raining on my street".
- Tide times come from a global ocean model. Expect them to be close to the BOM tide tables but not exact. Spot-check them against the BOM Botany Bay tide times for a week.
- UV is forecast, not measured.
- Open-Meteo's free tier is for non-commercial use, which this is.

## Device (next step, not decided yet)
This is still to come, per the brief. Things to check during testing:
- **Phone-sized screens are too small** at kitchen distance (see `docs/screenshots/a-day-phone.png`). Aim for 10" or larger.
- **Android tablet + Fully Kiosk Browser** handles auto-start, kiosk lock, screen-on and scheduled dimming. A charge limiter (some Samsungs cap at 85 %) is worth having for 24/7 power.
- **iPad + Guided Access** works but can't auto-start after a reboot or power cut.
