# Better rain forecasts for Sydney: plan

**Goal (owner, 29 Dec 2026):** beat the Bureau of Meteorology's rain forecast for the next two hours, for Sydney.
**Status:** pilot done, plan waiting for the owner's go-ahead. Nothing here runs on the live page yet.

> **Update, 30 Dec 2026:** the scoreboard is built and first models are scored. Rules, storm sets and results are in [bench/README.md](bench/README.md), which replaces the split below.

## Scoreboard (fix this first, don't change it afterwards)
- **Question scored:** the chance of rain (20 dBZ or more, roughly 0.6 mm/h) at each 1 km square within 100 km of the Terrey Hills radar, 10 to 120 minutes ahead. Heavy rain (35 dBZ, roughly 6 mm/h) is scored separately.
- **Main number:** Brier error (squared gap between the chance given and what happened), averaged over 30 to 90 minutes. Lower is better.
- **Opponent:** STEPS from the open-source `pysteps` library. The Bureau has published that it uses STEPS for its radar nowcasts. This is a stand-in: the Bureau's own version has more radars, tuning and gauge data.
- **Win:** at least 10% lower error than STEPS on storms the model never saw, with the 95% range (resampling whole storms) above zero, and no worse on heavy rain.
- **Everyday number:** "rain at Maroubra within the hour": hits, misses, false alarms.
- **Test storms:** at least 60 rain events, chosen by a fixed rule from the daily logs, all from 2026. Train on 2009-2024, tune on 2025, and open 2026 only to score a finished candidate. The 11 pilot events have been looked at, so leave them out of the final test.
- **Against the real Bureau app:** its nowcast isn't in any archive we found, and its feed carries a no-copy notice, so don't scrape it. Ask the Bureau for past nowcasts, or have the owner note what the app says on about 30 rainy days.

## Who we have to beat (researched 30 Dec 2026)
| Forecast | How it works | What we know about its skill | Can we score it? |
|---|---|---|---|
| Bureau radar nowcast (in its app, 90 min) | STEPS: moves the radar rain, adds a spread of possible outcomes | No published Sydney scores found | Not directly. Open STEPS is the stand-in |
| Bureau ACCESS-C / ACCESS-A | 1.5 km physics model, hourly data intake, nudged towards radar rain | ACCESS-A paper says it beats ACCESS-C. We couldn't confirm it's operational | No open archive found. Open-Meteo's archive had no Bureau values for 2026 |
| Google Global MetNet (Google Search) | Neural network on satellites plus the European model, 5 km, 15 min steps, 12 h | Beats raw ECMWF by about 0.18 CSI in the first hour, globally. Australian radar isn't among its inputs. Paper doesn't compare with radar extrapolation | Only by logging it live, terms and access not checked |
| Rainbow Weather | Commercial AI on radar and satellite, 4 h | CSI 0.37, F 0.54 for Australia on WeatherIndex, whose contact address is rainbow.ai, so not independent | By logging it live, needs a key (site says 10,000 free calls a month) |
| ECMWF IFS and AIFS | Global physics model, and its AI sibling | Best two of 11 at Sydney Airport, below | Yes |

### Our test: 11 global models at Sydney Airport (`models/results.txt`)
Hourly rain or no rain, 7,845 hours, 1 Feb to 27 Dec 2026, against the airport's half-hourly weather reports. Rain in 12.8% of hours. Each model's bias was corrected using the other months.
- Freshest run: ECMWF IFS 0.40 CSI, UK Met Office 0.39, ECMWF AIFS 0.38. A day ahead: AIFS is best on error, several tie at 0.34.
- **Blending all 11 cut the error by 11%** against the best single model (95% range 7 to 14%). A day ahead: 5% (1 to 8%).
- "Raining now, so raining in an hour" scores 0.49, better than any model. At 2 hours it's 0.38, level with them. So radar wins early, models win later, and the join is at about 2 hours.
- Limits: one point, one year, yes/no rain only. The freshest run flatters the models, because it ignores the hours they take to arrive.

## Two scoreboards
1. **Airport board, for everyone:** rain or not at Sydney Airport (add Bankstown, Richmond and Camden if their reports are good enough), 10 min to 12 h ahead, using only what was available at the time. Any forecast can enter, including commercial ones.
2. **Radar map board, for map forecasts:** the scoreboard above, against STEPS.

Commercial forecasts keep no public archive, so they can only be scored from the day we start logging.

## How to beat them
- **0-1 h:** radar motion with spreading chance (already level with STEPS), then growth and decay.
- **1-3 h:** weight radar against the model blend by how well each has done at that lead time. The biggest opening, because neither is good alone.
- **3-12 h:** the blend of 11 models, tuned to Sydney.
- Our edge is local tuning: global systems aren't tuned for one coast.

## Data (checked 29 Dec 2026)
- **Full catalogue of measured and forecast archives: [DATA.md](DATA.md)** (30 Dec 2026).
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
