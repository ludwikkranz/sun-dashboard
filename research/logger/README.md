# Forecast logger

Saves, about once an hour, what each forecast says for Sydney and what was then measured, so they can be scored against each other later. It runs free on GitHub's own machines (`.github/workflows/forecast-log.yml`), with no AI involved. Started 30 Dec 2026.

## What is saved
Five places: Sydney Airport (YSSY), Bankstown (YSBK), Richmond (YSRI), Camden (YSCN) and Maroubra.

| Key | What | Source |
|---|---|---|
| `metar` | Sydney Airport and Richmond reports of the last 3 hours, as issued: wind, gusts, temperature, pressure, rain or not. Bankstown and Camden are asked for but don't report here, day or night | aviationweather.gov |
| `models` | The next 36 hours, hourly, from 11 global models plus Open-Meteo's own pick (`best_match`) | Open-Meteo |
| `radar.measured` | Radar at each place, every 10 minutes | RainViewer |
| `radar.ours` | The page's backup forecast (moved radar picture; the only one before 1 Jan 2027), 10 to 120 minutes ahead, from every radar picture | `js/radar.js` + `js/nowcast.js`, run as they are |
| `radar.chance.stomps-1` | Chance of rain from our best model, as the page runs it. The number is `VERSION` in `js/stomps.js`, so a later model gets its own name and scores | `js/stomps.js` |
| `radar.chance.steps` | The same from STEPS, the open method the Bureau says it uses, on the same pictures | `maps.py` with pysteps |
| `radar.scores` | How wrong each map was, once the radar showed what happened | `maps.py` |
| `errors` | Sources that failed in that run. The rest is still saved | |

- `models.<model>.<place>` is one list per entry of `vars`, hourly from `t0`. Units: mm, °C, %, hPa, wind in knots, degrees it blows from. `null` means the model doesn't have it.
- Each radar value is `[dBZ at the place, % of the area within 5 km with rain (20 dBZ or more), same within 15 km]`.
- `radar.ours.<time>` is keyed by the radar picture it started from, so step 1 is that time + 10 min. `motion` is pixels (0.5 km x 4) per 10 minutes, then how well it matched. `code` is the version of the page that made it.
- Each `chance` value is `[% at the place, mean % within 5 km, mean % within 15 km]`, in 10-minute steps from the picture it is keyed by. STEPS is worked out once per picture, so it is only in the first file that could make it. It is missing when there is hardly any echo.
- Each entry of `scores` is one forecast map: `from` (picture), `min` ahead, `squares` scored (1 km, within 100 km of Maroubra), `wet` and `error` in 1/10,000. Error is the Brier score, the main number of `research/rain/bench`. `moved` is the old forecast, `still` is no movement, and `steps-endless` takes off what STEPS loses by having only 24 outcomes. Forecasts wait in a GitHub cache until their picture arrives, so each is scored once. If the cache is lost, some scores are missing.
- `v` is 2 from the first file with `chance` and `scores`.
- Times are Unix seconds in UTC. Runs overlap on purpose, because GitHub starts scheduled jobs late and sometimes skips one: drop repeats by time.
- **Expect gaps on 30 and 31 Dec 2026.** GitHub's scheduler ran only 2 of the first 16 hourly runs. Now each run books the next one through the `logger-pause` environment, which has a 50-minute wait timer (repo Settings > Environments); the schedule is only a backup. Delete or shorten the timer and the chain stops. The radar reaches back 2 hours, so pictures are lost when two files are more than 2 hours apart, and our forecasts when they are more than about 80 minutes apart.
- Forecasts for a picture are worked out up to 2 hours late, but only from pictures up to that time. Rain pictures themselves arrive some minutes late; compare `radar.generated` with the newest picture.

## Where it goes
One small file per run, attached to a monthly [release](https://github.com/ludwikkranz/sun-dashboard/releases) named `forecast-log-2026-12` and so on. That keeps it out of the repo and doesn't redeploy the page. To get a month: `gh release download forecast-log-2026-12 -D logs`

## Not saved
- **The Bureau's forecast.** Its feed says not to copy it.
- **Rainbow Weather.** Needs a key.
- **Whole radar pictures.** The repo is public, and RainViewer's terms cover personal and educational use, so only numbers at the five places are kept. New rain methods can't be rerun on this log, so a new best model starts its scores on the day it goes in; use the Bureau's open radar archive for that.

The global models are also archived by Open-Meteo (single runs since April 2026, ECMWF since March 2024). What this log adds is our own forecast, and which run was really available at each hour.

## Scoreboard
`node research/logger/score.js logs` compares our best model with STEPS, the old forecast and the 11 weather models, on exactly the same moments. Weather models can only say yes or no here, which the error punishes, so the fair fight is against STEPS. Don't read much into it before there are at least 10 wet days.

**When our best model changes:** raise `VERSION` in `js/stomps.js`. Nothing else is needed while the model keeps the same way in and out.

Test without internet, add `PYTHON=<python with requirements.txt>` to check STEPS and the scores too: `node research/logger/test.js`
