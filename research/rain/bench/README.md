# Rain benchmark for Sydney: rules and first results (30 Dec 2026)

## The score
**Rain score = how much of STEPS's forecast error we remove, in percent.** 0 is level with STEPS, 100 is perfect, and 10 or more counts as a win.

- For every 1 km square within 100 km of the Terrey Hills radar, a forecast gives the chance of rain (20 dBZ or more, about 0.6 mm/h) 10, 20 ... 120 minutes ahead.
- The error is the Brier score: the squared gap between the chance given and what happened (1 or 0). It is averaged over 30 to 90 minutes. Saying 80% when it rains costs 0.04; saying 80% when it stays dry costs 0.64.
- STEPS is the open version (pysteps, 24 possible outcomes) of the method the Bureau says it uses. It is a stand-in, not the Bureau's own system.
- Also reported: heavy rain (35 dBZ), squares that are dry now, hit share (hits / hits, misses and false alarms), and whether "70%" comes true 70% of the time.
- A result counts only if the 95% range, from resampling whole storms, stays above zero.

## Storms
Chosen by a fixed rule (`s/events.py`): any 5-hour window averaging over 1,500 km2 of echo in the radar's daily log, in an order set by a hash of the date.

| Set | Storms | Years | Use |
|---|---|---|---|
| Training | about 230 used | 2012 to Aug 2020, and 2024 | Fit models |
| Tuning | 50 | 2025 | Compare versions. **All model results below** |
| Bureau | 36 used | Oct 2021 to Sep 2023 | Against ACCESS-C. Never train on Sep 2020 to Sep 2023 |
| Final test | 80 fetched, not scored | 2026 | Open once, for a finished model |

This replaces the earlier split (train 2009-2024), which would have overlapped the Bureau years. The 2025 set has now been used to compare several models, so its scores are slightly flattering. Only the 2026 set can settle a claim.

## Results on 50 storms from 2025
| Forecast | Rain score (95% range) | Hit share at 30 / 60 / 120 min |
|---|---|---|
| Rain stays put | -94 | 0.33 / 0.27 / 0.23 |
| Dashboard's present method | -56 (-65 to -48) | 0.46 / 0.33 / 0.21 |
| Motion, with a chance that spreads out | -3 (-6 to 0) | 0.52 / 0.40 / 0.29 |
| STEPS | 0 | 0.52 / 0.41 / 0.31 |
| Motion features, tuned by boosted trees | +3 (-1 to 6) | 0.53 / 0.43 / 0.30 |
| The same plus trend, time of day, season, wind and ground | +5 (3 to 8) | 0.54 / 0.44 / 0.34 |
| Small neural net on the moved pictures | +6 (3 to 8) | 0.55 / 0.44 / 0.33 |
| **Trees and net averaged** | **+7 (4 to 9)** | 0.55 / 0.45 / 0.35 |

- Not a win yet: the bar is 10.
- Heavy rain: +1.5 (-0.6 to 5), so no clear gain.
- The blend is too timid. At 60 minutes, when it says 59% it rains 71% of the time. That may be fixable by training on newer storms.
- The present method scores badly mostly because it says yes or no instead of a chance. The blend's error is 40% lower.

![Error by lead time](error-by-lead.png)

## Against the Bureau's own Sydney model (`results-bureau.txt`)
Chance of at least 0.2 mm in the hour, 36 storms, 2021 to 2023. ACCESS-C is the newest run at least 5 hours old, our estimate of what was available. Both sources got the same small correction, fitted on other storms.

| | Hour 1 | Hour 2 |
|---|---|---|
| Simple radar motion, error against ACCESS-C | 45% lower (37 to 53) | 18% lower (9 to 26) |
| Both together | 46% lower (38 to 53) | 21% lower (14 to 28) |

This tests radar motion, not the AI blend, and ACCESS-C is not the Bureau's nowcast, so it doesn't show that we beat the Bureau's app. It does show the weather model adds a little in hour 2.

## Mountains and coast (`results-terrain.txt`)
Method: carry the rain forward 30 minutes by motion alone, then compare with what the radar saw. 231 training storms, 185 with enough rain.

- **Rain coming in off the sea** (27 storms) shows a pattern: 11% less rain area on the plain 15 to 40 km inland (5 to 20), 10% more over hills of 200 to 600 m (1 to 19), and 13% less above 600 m (4 to 23).
- **Rain heading out to sea** (126 storms) shows much less. The low country far inland loses 8% (3 to 16).
- **It doesn't improve the forecast yet.** Trees with and without elevation, coast, slope and position score the same: a -0.2% difference overall, and -0.1% (-2.3 to 1.6) on the 15 onshore storms of 2025. Either the recent pictures already hold the information, or there are too few onshore storms.
- **Trap:** radar beams hitting hills look like permanent rain. Before removing those squares (10% of the circle), the mountains seemed to boost rain amount by 30%. After, 14% (1 to 31).
- Many groups were compared, so one or two of these ranges could miss zero by chance.

![Radar over the ground, and where onshore rain grows](terrain-radar.png)

## Limits
- One radar, lowest beam only. "Rain" is radar echo, not measured rain.
- Before mid-2020 the scans came every 6 minutes, so times are off by up to 3 minutes in training.
- Scored only where the incoming air was already in radar view, which leaves out some fast storms at long lead times.
- The live page uses RainViewer's pictures. Nothing here has been tested on those.

## Next, in order
1. Add a weather model (ACCESS-C style, or the 11-model blend) for 60 to 120 minutes.
2. More training storms. Turned and mirrored copies lifted the net from +3 to +6, which suggests it is short of data. About 1,600 more days from 2012 to 2024 qualify.
3. Newer training storms and an extra correction for the timid chances.
4. Check on RainViewer pictures, then open the 2026 set once.

## Running it
`s/nci.py` fetches only the lowest beam out of each daily zip, about 0.2 to 2.5 MB a scan instead of up to 16. From this folder, with Python 3.12 (`numpy scipy h5py lightgbm torch pysteps opencv-python-headless scikit-learn matplotlib pillow`) and Node, make the folders in `.gitignore`, then run:

`lists.py 2012 ... 2026`, `events.py`, `get.py <set> 5`, `terrain.py`, `clutter.py`, `feat.py 4`, `base.py 4 tune`, `train.py full,nogeo,phys 20,35`, `evalu.py 4 tune`, `cprep.py 4 tune,train`, `cnn.py 45 cnn2 aug`, `evalc.py tune cnn2 aug`, `table.py tune sc2`. Terrain: `grow.py 4`, `growan.py`. Bureau: `access.py`, `bureau.py 2`.

No paid computing was used: 4 processor cores, with 27 minutes of training for the net. The radar files and trained models are in the project's shared folder, `rain-benchmark/`.
