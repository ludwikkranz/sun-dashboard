# Rain benchmark for Sydney: rules and results (updated 1 Jan 2027)

**Where it stands:** trained on 1,541 storms, our best mix has 11% less error than STEPS on 415 storms it never saw, which clears the 10% bar as written. Part of that lead is STEPS running with only 24 possible outcomes. Against an idealised STEPS with unlimited outcomes the lead is 8%. Against the Bureau's Sydney weather model it has 57% less error in the first hour and 31% less in the second. The 2026 storms are still sealed. A lighter version is [on the dashboard](#on-the-dashboard).

The owner calls the final mix **STOMPS**. Five test storms replayed on a map, STOMPS against STEPS against the radar, one of them a clear loss: [examples](https://ludwikkranz.github.io/sun-dashboard/research/rain/examples/). Made by `s/ex1.py` and `s/ex2.py`. STOMPS has less error on 399 of the 415 test storms; the 16 losses are mostly nearly dry days.

![Results](results-all.png)

## Results on all the rainy days
2,588 storms from 2012 to 2026 are downloaded. Outside the Bureau years and 2026, whole wet spells were dealt at random: about 80% to training (6% of all storms held back to decide when to stop and how to mix) and 20% to testing. No wet spell is on both sides. The final mix was chosen on the held-back storms, then everything was scored on the test storms once.

| Forecast | Rain score against STEPS (95% range) | Against STEPS with unlimited outcomes | Heavy rain score |
|---|---|---|---|
| Rain stays put | -97 | | -94 |
| Dashboard's present method | -60 (-63 to -58) | | -61 |
| Motion, with a chance that spreads out | -5 (-6 to -3) | -9 | 0 |
| STEPS, 24 outcomes | 0 | -4 | 0 |
| Trees, 250 storms | +6 (5 to 7) | | +6 |
| Trees, 1,541 storms, no ground features | +8 (7 to 9) | | +7 |
| Trees, 1,541 storms | +8 (7 to 9) | +5 | +7 |
| Neural net, 250 storms | +4 (3 to 6) | | +4 |
| Neural net, 1,541 storms, no turned copies | +10 (10 to 11) | +7 | +9 |
| Neural net, 1,541 storms, turned copies | +11 (10 to 11) | +7 | +10 |
| **Final mix: both big nets and the trees** | **+11.3 (10.6 to 12.0)** | **+7.9 (7.2 to 8.7)** | **+10.6 (9 to 13)** |

- **More storms is what worked.** The same net went from 4 to 11 when it saw 1,541 storms instead of 250. The trees gained much less.
- **Mixing adds little now:** under 1 point over the best single net. One net alone would be the sensible thing to run.
- **Ground features still add nothing** (0.0%, -0.3 to 0.4, head to head).
- **The timid chances are fixed.** When the mix says 59% at 60 minutes, it rains 55% of the time; the plain average of the three models says 59% and gets 59%.
- It beats STEPS in every test year, by 6% (2023, only 4 storms) to 14%. Against the dashboard's present method the error is 45% lower.
- Ranges come from redrawing whole wet spells. Full table: `results-all.txt`.

**The catch with STEPS.** With 24 possible outcomes its chances are a bit grainy, which costs it about 4% in error. The standard correction takes that off (`s/fair.py`). I also ran STEPS with 96 outcomes on 20 random test storms (`s/steps96.py`). Its error fell by 1%, where the formula expects about 3%, but 20 storms are too few to tell those apart. The true lead over a large STEPS is probably 8 to 10%. So the bar was cleared by the rules we set, and would be missed against the strongest possible STEPS. Worth settling which one counts before opening 2026.

## Why it beats STEPS
Tested for the owner's lesson on 1 Jan 2027, with `s/whydiff.py` and `s/hide.py`.

- **The recent past carries the lead.** On 60 test storms one net (`netAll`, one view) had 11.0% less error than STEPS. Told that nothing had changed in 50 minutes, it fell to -0.3% (-2.5 to 2.0). With time and season swapped: 10.6%. With the wind hidden: 9.1%. The net wasn't retrained, so this overstates how much each input matters.
- **It sorts wet from dry better.** STEPS's percentages are already well tuned: that part is 0.3 of its 42.5 error. At 60 minutes, 14% of the rain fell where STEPS said under 5%, against 8% for STOMPS.
- **It foresees growth and decay of the wet area better.** In the 206 test storms with over 3% wet, STEPS missed the change after an hour by 2.4 points and STOMPS by 1.7. STEPS matches every outcome to the rain amounts it started with, so it can't forecast growth.
- It still had 11% less error in storms whose rain area held steady, so growth of the total isn't the whole story.
- pysteps 2 changed its interface, so these scripts need `"pysteps<2"`.

## On the dashboard
Live since 1 Jan 2027, approved by the owner. The page runs the two big nets averaged, without the trees: on the storms set aside for choosing, that scored the same as the full mix (36.19 against 36.13). It measures the rain's motion with the page's own `js/nowcast.js`, and uses one view of each net instead of eight.

| Check of the page's own code | Result |
|---|---|
| 222 starts in the 2024 and 2025 test storms, Bureau radar redrawn as RainViewer tiles (`s/pagetest.py`) | 10.3% less error than STEPS (6.8% against unlimited outcomes), 43% less than the dashboard's old forecast. Says 5.6% on average, happens 5.8% |
| Real RainViewer pictures, 17 places around the world where it was raining on 1 Jan 2027, 30 to 70 minutes ahead (`s/rvget.py`, `s/rvtest.py`, `s/rvjs.py`) | 5% less error than STEPS, 42% less than simply moving the rain. STEPS won in 4 of the 17 |

- **RainViewer's pictures read stronger than the Bureau's raw radar:** about 4 dB at the same spot, and 20% of the area wet against 12%, in the rain of 31 Dec 2026 (`s/rvcal.py`). So "rain" on the map is a bit more generous than in the benchmark. The nets cope, because they are scored against the same pictures they see.
- It holds up between 100 and 140 km from the middle too (9% less error than STEPS), so the map shows 140 km.
- Still untested: a run of real Sydney rain on RainViewer's pictures. There was none to replay.

## Against the Bureau's weather model, all usable storms
Chance of at least 0.2 mm in the hour, 420 storms, late Sep 2020 to Sep 2023, none used in training. Every source got the same small correction, fitted on other wet spells. Full table: `results-bureau-all.txt`.

| Error x1000 | First hour | Second hour |
|---|---|---|
| ACCESS-C, newest run at least 5 hours old | 110 | 108 |
| Simple radar motion | 55 | 84 |
| STEPS | 54 | 86 |
| **AI mix** (plain average of the three) | **48** | **75** |
| AI mix and ACCESS-C together | 48 | 75 |

- AI mix against ACCESS-C: 57% lower (54 to 59) in the first hour, 31% lower (28 to 33) in the second. Against STEPS: 11% and 12% lower.
- Adding ACCESS-C to the AI mix helps nothing within 2 hours. The earlier hint that it helps in the second hour held only for simple radar motion.
- Beating ACCESS-C this early is expected, because it is hours old by the time it arrives. It is **not** the Bureau's nowcast or its app, and we have no archive of those.

## The score
**Rain score = how much of STEPS's forecast error we remove, in percent.** 0 is level with STEPS, 100 is perfect, and 10 or more counts as a win.

- For every 1 km square within 100 km of the Terrey Hills radar, a forecast gives the chance of rain (20 dBZ or more, about 0.6 mm/h) 10, 20 ... 120 minutes ahead.
- The error is the Brier score: the squared gap between the chance given and what happened (1 or 0). It is averaged over 30 to 90 minutes. Saying 80% when it rains costs 0.04; saying 80% when it stays dry costs 0.64.
- STEPS is the open version (pysteps, 24 possible outcomes) of the method the Bureau says it uses. It is a stand-in, not the Bureau's own system.
- Also reported: heavy rain (35 dBZ), squares that are dry now, hit share (hits / hits, misses and false alarms), and whether "70%" comes true 70% of the time.
- A result counts only if the 95% range, from resampling whole storms, stays above zero.

## Storms in the first round
Chosen by a fixed rule (`s/events.py`): any 5-hour window averaging over 1,500 km2 of echo in the radar's daily log, in an order set by a hash of the date.

| Set | Storms | Years | Use |
|---|---|---|---|
| Training | about 230 used | 2012 to Aug 2020, and 2024 | Fit models |
| Tuning | 50 | 2025 | Compare versions. **All model results below** |
| Bureau | 36 used | Oct 2021 to Sep 2023 | Against ACCESS-C. Never train on Sep 2020 to Sep 2023 |
| Final test | 80 fetched, not scored | 2026 | Open once, for a finished model |

This replaces the earlier split (train 2009-2024), which would have overlapped the Bureau years. The 2025 set has now been used to compare several models, so its scores are slightly flattering. Only the 2026 set can settle a claim.

## First round: 50 storms from 2025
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

## First round against the Bureau's model (`results-bureau.txt`)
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
1. Agree which STEPS counts for the 10% bar.
2. Check it on Sydney rain through RainViewer, as it falls.
3. Freeze one model and open the 2026 set once.
4. Ideas for more: a bigger net, several nets with different random starts, nearby radars for rain that starts outside the picture.

## Running it
`s/nci.py` fetches only the lowest beam out of each daily zip, about 0.2 to 2.5 MB a scan instead of up to 16. From this folder, with Python 3.12 (`numpy scipy h5py lightgbm torch "pysteps<2" opencv-python-headless scikit-learn matplotlib pillow`) and Node, make the folders in `.gitignore`, then run:

`lists.py 2012 ... 2026`, `events.py`, `get.py <set> 5`, `terrain.py`, `clutter.py`, `feat.py 4`, `base.py 4 tune`, `train.py full,nogeo,phys 20,35`, `evalu.py 4 tune`, `cprep.py 4 tune,train`, `cnn.py 45 cnn2 aug`, `evalc.py tune cnn2 aug`, `table.py tune sc2`. Terrain: `grow.py 4`, `growan.py`. Bureau: `access.py`, `bureau.py 2`.

Second round (after `events.py`): `getmore.py`, `getrev.py` and `getfull.py` download, `odd.py` finds misread pictures, `split.py`, `feat.py`, `lprep.py 3 pool`, `lprep.py 3 bureau`, `base2.py 3`, `access2.py`, `bsteps.py 3`, `trees.py treesAll none`, `trees.py treesNoGround geo`, `trees.py trees250 none 250`, `lnet.py 130 netAll`, `lnet.py 45 net250 n=250`, `lnet.py 130 netNoTurn turn=0`, `eval3.py 4 fit`, `eval3.py 4 score`, `table3.py`, `fair.py`, `bureau3.py 4`. Drop the days in `odd.json` from `split.json` before training; the copy here already has them out.

No paid computing was used: 4 processor cores, with 27 minutes of training for the first net and about 2 hours for each big one. The radar files and trained models are in the project's shared folder, `rain-benchmark/`.
