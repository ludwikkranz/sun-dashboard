# Better rain forecasts for Sydney: plan

**Goal (owner, 29 Dec 2026):** beat the Bureau of Meteorology's rain forecast for the next two hours, for Sydney.
**Status:** pilot done, plan waiting for the owner's go-ahead. Nothing here runs on the live page yet.

## Scoreboard (fix this first, don't change it afterwards)
- **Question scored:** the chance of rain (20 dBZ or more, roughly 0.6 mm/h) at each 1 km square within 100 km of the Terrey Hills radar, 10 to 120 minutes ahead. Heavy rain (35 dBZ, roughly 6 mm/h) is scored separately.
- **Main number:** Brier error (squared gap between the chance given and what happened), averaged over 30 to 90 minutes. Lower is better.
- **Opponent:** STEPS from the open-source `pysteps` library. The Bureau has published that it uses STEPS for its radar nowcasts. This is a stand-in: the Bureau's own version has more radars, tuning and gauge data.
- **Win:** at least 10% lower error than STEPS on storms the model never saw, with the 95% range (resampling whole storms) above zero, and no worse on heavy rain.
- **Everyday number:** "rain at Maroubra within the hour": hits, misses, false alarms.
- **Test storms:** at least 60 rain events, chosen by a fixed rule from the daily logs, all from 2026. Train on 2009-2024, tune on 2025, and open 2026 only to score a finished candidate. The 11 pilot events have been looked at, so leave them out of the final test.
- **Against the real Bureau app:** its nowcast isn't in any archive we found, and its feed carries a no-copy notice, so don't scrape it. Ask the Bureau for past nowcasts, or have the owner note what the app says on about 30 rainy days.

## Data (checked 29 Dec 2026)
- Archive: `https://thredds.nci.org.au/thredds/catalog/rq0/71/catalog.html`. Sydney (Terrey Hills), 2009 to yesterday, a scan every 5 minutes, CC BY 4.0. Cite Soderholm, Protat and Jakob 2019, doi 10.25914/5cb686a8d9450. Wollongong is radar 3.
- A day is about 1 to 2.3 GB and downloads ran at about 1.5 MB/s in total, so fetch rain events, not everything. `pick.py` finds them from the small daily logs: 127 of 341 logged days in 2026 averaged over 1,500 km2 of echo.
- It's a day behind, so the live page still needs RainViewer's pictures. Any method must also be checked on those.

## Pilot (11 events in 2026, 44 forecasts, `pilot-results.txt`)
| Method | Hit share at 30 min | at 60 min | at 120 min | Error 30-90 min against "stays put" |
|---|---|---|---|---|
| Rain stays put | 0.39 | 0.27 | 0.28 | - |
| Our live method | 0.50 | 0.42 | 0.34 | 21 to 28% lower |
| Standard flow + spreading chance | 0.55 | 0.45 | 0.38 | 44 to 51% lower |
| STEPS | 0.54 | 0.44 | 0.33 | 45 to 52% lower |

- Turning the moved rain into a chance that spreads with time cut the error by **31%** against our live method (95% range 23 to 35%).
- That simple version is level with STEPS: 3% worse, range 9% worse to 4% better.
- Limits: few events, one radar, spreading and yes/no cut-offs picked by hand and not tuned for anyone. Fast scattered showers were bad for every method (hit share under 0.15 at 60 min in 4 of 11 events).

## Stages, each with a stop point
1. **Match STEPS on the live page.** Show the chance of rain, spreading with time. Check it on RainViewer pictures.
2. **Build the scoreboard.** Fetch 60 test events (about 3 hours of downloading) and score everything once.
3. **Cheap improvements.** Growth and decay trends, blending in the weather model, Wollongong radar, wind and land/sea effects. Stop here if the win is reached.
4. **Train a small neural network** on about 300 events (about 13 hours of downloading, needs a rented GPU). Go only if stage 3 falls short.
5. **Prove it live.** Log each forecast and score it when the next pictures arrive, for at least 30 rain days, then compare with the Bureau's app.

## Running it
Python with `numpy scipy h5py "pysteps<2"` and Node, in this folder: `python pick.py`, `python fetch.py`, `python score.py grid/<day>.npz` per event, `python agg.py`. Make a `grid` folder first.
