# Sun Dashboard: project brief

This brief is the owner's instructions for the project. Read it before doing anything.

## What we're building

A dashboard that runs **24/7 on a screen in the kitchen**, mounted on or near the fridge.
It shows beach and weather conditions for **Maroubra Beach, Sydney** (around -33.950, 151.257).
It can include other nearby beaches too.

### Must show
- **Live camera footage** of Maroubra Beach, and possibly other beaches such as Maroubra North/South, Coogee and Bondi.
- **Real-time weather**, such as temperature and conditions.
- **Wind**, now and as a forecast.
- **UV rating**.
- **Rain radar**.
- Anything else that is weather or beach related and useful. Good candidates are swell and waves, tides, water temperature, and sunrise and sunset.

### Hard requirements
- **Reliability comes first.** The screen is never touched, so it has to look after itself:
  - If the camera stream drops, it **reconnects automatically**. Use retry with backoff and a watchdog for frozen video or a dead stream. If the cam stays offline, fall back to another cam or a snapshot.
  - **All data must stay up to date.** Refresh each source on a sensible interval. Show "last updated" times, and mark any value that has gone stale.
  - Recover from network loss, API errors and long uptime. Avoid memory leaks. A periodic full page reload is fine as a last resort.
- Make it readable from across a kitchen: large type, high contrast, and a dim or night mode to consider.

## Process the owner asked for
1. **Work out which data sources are available** and confirm they actually work. Prefer free sources with no API key and with CORS, so the page can run as a static site.
2. **Build a couple of different dashboard versions or layouts** for the owner to choose from.
3. The owner tests the chosen version.
4. **Only then** we choose the **device**. The likely choice is a second-hand Android phone or tablet, or an iPad. Kiosk mode, screen burn-in, charging 24/7 and auto-start all matter for that choice.

## Research so far (session 1, cut short because the network was blocked)

### Camera candidates
- **Randwick City Council beach cams.** This is the official source, with Maroubra North, Maroubra South, Coogee and Yarra Bay. The council says they sometimes go offline and repairs aren't always quick, which is another reason the fallback logic matters.
  - https://www.randwick.nsw.gov.au/facilities-and-recreation/explore-randwick-city/beach-cams
  - https://www.randwick.nsw.gov.au/community/randwick-city/smart-city/smart-beaches (Smart Beach dashboard. Some of its data is delayed.)
- Third-party sources are unofficial and may be offline:
  - https://www.windfinder.com/webcams/maroubra_beach
  - https://www.surf-forecast.com/breaks/Maroubra-Beach/webcams/latest
  - https://balticlivecam.com/cameras/australia/sydney/coogee-beach (relays the council's Coogee stream)
- Surfline and Coastalwatch both have Maroubra cams, but they're paywalled and probably can't be embedded.
- No YouTube 24/7 Maroubra stream was found yet.
- **TODO:** find the actual stream URLs (HLS `.m3u8` or an embed) behind the council cams, then check whether they can be embedded and whether CORS allows it.

### Data source candidates (none verified yet)
- **Open-Meteo** (`api.open-meteo.com`): current weather, hourly wind forecast, UV index, sunrise and sunset. Free, no key, CORS enabled.
- **Open-Meteo Marine** (`marine-api.open-meteo.com`): wave and swell height, period and direction, sea surface temperature, and `sea_level_height_msl` for tides.
- **RainViewer** (`api.rainviewer.com`, tiles on `tilecache.rainviewer.com`): rain radar tiles, free.
- **BOM** (`api.weather.bom.gov.au`): the unofficial JSON API used by the BOM site. Useful for observations and warnings, but not guaranteed.
- **ARPANSA** (`uvdata.arpansa.gov.au/xml/uvvalues.xml`): measured real-time UV for Sydney. Probably no CORS, so it may need a small proxy.

## Status after session 2 (3 Dec 2026)
- Steps 1 and 2 are done. Data sources are verified (see README "Data sources"), and three layouts are built: `a.html` Cam Hero, `b.html` Data Wall, `c.html` Ambient.
- Cams: the council `.m3u8` returns 403 outside the council's site. Don't circumvent it. We use the public snapshot JPEGs at `randwickcc-thumb.secdn.net/randwickcc-channel/play/<id>/thumbnail.jpg` (CORS `*`, about 60 s updates).
- The BOM API carries a "must not use, copy or share" notice, so it isn't used. Beachwatch has no CORS, so it's wired in but needs a proxy.
- `node tests/run.js` is the self-test (fixtures plus a fake clock). Run it after changes.
- Session 3: the owner picked **Version C**. It now shows Maroubra North and South (split view by default, or `?view=swipe`). Tide was removed at the owner's request. Wind is in knots, with a shaft arrow pointing where the wind blows.
- Git: commit everything straight to `main`. Don't create new branches (owner's instruction, 29 Dec 2026).
- The site is live on GitHub Pages: https://ludwikkranz.github.io/sun-dashboard/c.html. Every push to `main` deploys.
- Claude artifacts block all outside requests, so the live dashboard can't run there.
- Session 4 (29 Dec 2026), owner's requests: Version C shows **one picture at a time** with left/right arrows (Maroubra North, South, Malabar, Little Bay, Yarra Bay), zoom, radar times relative to now (-60 to +120 min), hourly rain beside the radar, and ratings for crowds, surf and kiting.
- Owner's surf profile: catches green waves; ideal is waist to chest high; put off by chop, big or powerful waves, and crowds. Kiting: 18-28 kn. **Keep asking for feedback** on the ratings and tune `PREFS` in `js/ratings.js`.
- Kite spots (owner): **Monterey** (186 The Grand Parade, Botany Bay; onshore and side-onshore), **Yarra Bay** and perhaps **Umina** (both roughly onshore only). Monterey is good in a straight southerly too. Umina is only worth the drive at 22 kn or more, onshore. Kurnell is too far. Spots4Kite says kiting is banned at Yarra Bay; not confirmed by the council.
- Session 5: the page scrolls. The radar is its own section below the first screen, separate from the cams, in BOM's colours with a play button. The data stays RainViewer's. Under the map is a 24-hour chart (chance as an area, mm as bars) with a one-line summary.
- Surfer marking (owner's idea, tested 29 Dec 2026): **not feasible from the public stills**. A surfer is about 5 px, the same as a whitecap. COCO-SSD on 4x tiles found 2 people in 5 frames; a speck finder flagged 250+ per frame, mostly chop. Retry if the council grants the live video, where people can be told from foam by movement.
- Rain map after "Now" (session 5): the owner called the model forecast rubbish (rain vanished right after "Now"). It then became radar extrapolation in `js/nowcast.js`: motion from the last 5 pictures, no growth or decay (since 1 Jan 2027 only the backup for STOMPS). Don't go back to the Open-Meteo grid.
- Malabar (owner, session 5): the owner surfs the **left on the reef**, and says it only works when Maroubra is really big and the swell comes from just the right direction. Measured open-sea window from the reef: about 134-156°. The 40% size factor is from a surf guide, so ask after a big south-easterly swell and tune `PREFS.surf.spots`.
- **Rain forecasting (owner, 29 Dec 2026) is now a main goal:** beat the Bureau for Sydney, 0-2 h ahead. Plan, metric and pilot results are in `research/rain/README.md`. Competitors, the Sydney Airport test of 11 models and the two scoreboards are in that README.
- **Forecast logger** (30 Dec 2026): GitHub saves our best model (STOMPS), STEPS, 11 weather models, airport reports and radar hourly to monthly releases, and scores the maps. The owner wants the best model of the time always in it, next to the state of the art. Scoreboard: `node research/logger/score.js <folder>`. See `research/logger/README.md`. It runs `js/radar.js`, `js/nowcast.js` and `js/stomps.js` outside the browser, so run `node research/logger/test.js` after changing either.
- **Rain benchmark** (updated 1 Jan 2027): rules, storm sets and results are in `research/rain/bench/README.md`. Trained on 1,541 storms, the best mix (the owner calls it **STOMPS**) has 11% less error than STEPS on 415 unseen storms (goal 10%; about 8 to 10% against a STEPS with more members) and far less than the Bureau's ACCESS-C. The storms from 2026 are sealed: score them once, with a finished model. Example storms on a map: `research/rain/examples/`.
- **STOMPS is on the dashboard** (owner approved the look, 1 Jan 2027): in Version C the map after "Now" shows its chance of rain in blue, within 140 km. Code: `js/stomps.js`, `tools/stomps/`. The old moved-picture forecast is the backup. Raise `VERSION` in `js/stomps.js` when the weights or wasm change; the forecast log files its scores under it. Ask the owner how it does in real rain.
- Next: the owner tests C on a real screen, then we pick the device.

## Environment needed for the next session
The default cloud environment blocked every one of these hosts. Use an environment whose network allows at least:

```
api.open-meteo.com
marine-api.open-meteo.com
api.rainviewer.com
tilecache.rainviewer.com
uvdata.arpansa.gov.au
api.weather.bom.gov.au
reg.bom.gov.au
www.randwick.nsw.gov.au
randwick.nsw.gov.au
www.youtube.com
www.windfinder.com
www.surf-forecast.com
tile.openstreetmap.org
cdn.jsdelivr.net
cdnjs.cloudflare.com
```

It will also need any host the council cam streams turn out to be served from. Discover those hosts and add them.

## Owner preferences
Be honest and objective. A bit of sarcasm and sass is welcome.
