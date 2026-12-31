# Forecast logger

Saves, about once an hour, what each forecast says for Sydney and what was then measured, so they can be scored against each other later. It runs free on GitHub's own machines (`.github/workflows/forecast-log.yml`), with no AI involved. Started 30 Dec 2026.

## What is saved
Five places: Sydney Airport (YSSY), Bankstown (YSBK), Richmond (YSRI), Camden (YSCN) and Maroubra.

| Key | What | Source |
|---|---|---|
| `metar` | Sydney Airport and Richmond reports of the last 3 hours, as issued: wind, gusts, temperature, pressure, rain or not. Bankstown and Camden are asked for but don't report here, day or night | aviationweather.gov |
| `models` | The next 36 hours, hourly, from 11 global models plus Open-Meteo's own pick (`best_match`) | Open-Meteo |
| `radar.measured` | Radar at each place, every 10 minutes | RainViewer |
| `radar.ours` | Our live page's rain forecast, 10 to 120 minutes ahead, from every radar picture | `js/radar.js` + `js/nowcast.js`, run as they are |
| `errors` | Sources that failed in that run. The rest is still saved | |

- `models.<model>.<place>` is one list per entry of `vars`, hourly from `t0`. Units: mm, °C, %, hPa, wind in knots, degrees it blows from. `null` means the model doesn't have it.
- Each radar value is `[dBZ at the place, % of the area within 5 km with rain (20 dBZ or more), same within 15 km]`.
- `radar.ours.<time>` is keyed by the radar picture it started from, so step 1 is that time + 10 min. `motion` is pixels (0.5 km x 4) per 10 minutes, then how well it matched. `code` is the version of the page that made it.
- Times are Unix seconds in UTC. Runs overlap on purpose, because GitHub starts scheduled jobs late and sometimes skips one: drop repeats by time.
- **Expect gaps on 30 and 31 Dec 2026.** GitHub's scheduler ran only 2 of the first 16 hourly runs. Now each run books the next one through the `logger-pause` environment, which has a 50-minute wait timer (repo Settings > Environments); the schedule is only a backup. Delete or shorten the timer and the chain stops. The radar reaches back 2 hours, so pictures are lost when two files are more than 2 hours apart, and our forecasts when they are more than about 80 minutes apart.
- Forecasts for a picture are worked out up to 2 hours late, but only from pictures up to that time. Rain pictures themselves arrive some minutes late; compare `radar.generated` with the newest picture.

## Where it goes
One small file per run, attached to a monthly [release](https://github.com/ludwikkranz/sun-dashboard/releases) named `forecast-log-2026-12` and so on. That keeps it out of the repo and doesn't redeploy the page. To get a month: `gh release download forecast-log-2026-12 -D logs`

## Not saved
- **The Bureau's forecast.** Its feed says not to copy it.
- **Rainbow Weather.** Needs a key.
- **Whole radar pictures.** The repo is public, and RainViewer's terms cover personal and educational use, so only numbers at the five places are kept. New rain methods can't be rerun on this log; use the Bureau's open radar archive for that.

The global models are also archived by Open-Meteo (single runs since April 2026, ECMWF since March 2024). What this log adds is our own forecast, and which run was really available at each hour.

Test without internet: `node research/logger/test.js`
