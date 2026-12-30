# Sydney weather data for the benchmark (searched 30 Dec 2026)

**Tested** = downloaded and looked at. **Read** = from the provider's own pages; the site was blocked from this session, so the files still need opening.

## 1. What actually happened (source of truth)
| Data | What it logs | Period | Status |
|---|---|---|---|
| Terrey Hills radar, [NCI](https://thredds.nci.org.au/thredds/catalog/rq0/71/catalog.html) | Rain echo about every 1 km, every 5 min. Not a direct rain measurement | 2009 to yesterday | Used in the pilot |
| Airport reports (METAR), Iowa State archive | Sydney Airport every 30 min: wind, gusts, temperature, pressure, visibility, present weather. Some carry rain in the last 10 min and since 9am | Used Feb-Dec 2026; full span not checked | Used in the model test |
| Same reports in [NOAA hourly files](https://noaa-global-hourly-pds.s3.amazonaws.com/) | As above, plus about 20 stations hourly (wind, temperature; rain mostly as 6 h and 24 h totals) | Airport checked 2006 to 24 Aug 2025, where the files stop | Tested |
| Daily gauges, [NOAA GHCN](https://noaa-ghcn-pds.s3.amazonaws.com/) | Rain per day (9am to 9am) | Randwick 1888 to Dec 2026, Sydney Airport 1929 to Dec 2026, Canterbury 1995 to Dec 2026, Centennial Park 1900 to Jul 2026 | Tested |
| [NSW air quality stations](https://www.environment.nsw.gov.au/sites/default/files/air-quality-application-programming-interface-user-guide-210346.pdf) | Hourly rain, wind speed and direction. Open, guide mentions no key | History by date range; start per station unknown | Read |
| Bureau one-minute station data | Everything, each minute | Archive exists; price and terms not found | Ask the Bureau |

Checks on the 2024 NOAA files:
- Hourly wind is near complete at Sydney Airport, Bankstown, Canterbury, Olympic Park, Terrey Hills and Richmond.
- Little Bay, closest to Maroubra, is patchy (2,032 hourly reports in 2024) and has no rain.
- Rain codes in the airport reports are patchy in NOAA's copy: 7,837 reports in 2023, 6,634 in 2024, almost none before 2021 and none in 2025. Richmond has them 2018 to 2024.
- Where present they agree with the daily gauge: within 1 mm on 590 of 639 days in 2023-24. Totals run low because reports are missing.

## 2. What was forecast (archives to score against)
| Forecast | What is archived | Period | Status |
|---|---|---|---|
| **Bureau official forecast**, data.gov.au ([2015-16](https://www.data.gov.au/data/dataset/weather-forecasting-verification-data-2015-05-to-2016-04), [2016-17](https://data.gov.au/data/dataset/0bfba2bc-2042-4ae3-91a1-17e4414e4391), [2017-18](https://data.gov.au/data/dataset/82e2ab28-5437-456f-aca2-fd23ce41cd37)) | About 500 stations, up to 7 days ahead. 3-hourly chance and amount of rain, hourly temperature, wind in 2017-18. Matching hourly observations included | May 2015 to Apr 2018 | Read. The columns come from the [2016-17 brochure](https://data.gov.au/data/dataset/0bfba2bc-2042-4ae3-91a1-17e4414e4391/resource/25c70326-8ca9-4e7d-a185-27e4b694ca9f/download/etadatabrochurefinal2017.pdf); Sydney stations not confirmed. The licence is stated inconsistently |
| **Bureau global model, ACCESS-G**, [Open-Meteo](https://open-meteo.com/en/docs/bom-api) | Hourly rain, wind, temperature on a roughly 15 km grid. Runs are stitched together, so lead time is not separable | 1 Jan 2024 to Jun 2025, then the Bureau stopped the feed | Tested |
| **Google WeatherNext 3**, [Google](https://developers.google.com/weathernext/guides/faq) | Hourly rain, 10 km grid, up to 15 days, many possible outcomes | 2024 to now (one page says 2024-25 is still being filled in) | Read. Needs a free request form. Not the same product as Google Search's MetNet nowcast |
| Google WeatherNext 2 | 6-hourly rain, 25 km | 2022 to now | Read, same form |
| ECMWF, single runs, [Open-Meteo](https://open-meteo.com/en/docs/single-runs-api) | Each run kept whole, so lead time is exact | Mar 2024 to now. Most other models from Apr 2026 | Read |
| About 11 global models, 1 to 7 days ahead, [Open-Meteo](https://open-meteo.com/en/docs/previous-runs-api) | Hourly rain and wind, by days ahead | Mostly Jan 2024 to now | Used in the model test |
| ECMWF, GraphCast, Pangu, GenCast and others, WeatherBench 2 | 6 h or 12 h steps on a coarse grid | ECMWF 2016 to 2022 | Listed, files not opened |
| GFS (US), [NOAA](https://noaa-gfs-bdp-pds.s3.amazonaws.com/) | Every run, raw files | 2021 to now | Listed, files not opened |
| OpenWeather [bulk history](https://openweathermap.org/api/history-forecast-bulk.md) | Hourly rain and chance of rain, 16 days ahead, 4 runs a day | Oct 2017 to now | Read. Paid, price not shown |
| Visual Crossing [historical forecasts](https://www.visualcrossing.com/resources/documentation/weather-api/historical-forecast-api/) | Past forecasts by day | Start not stated | Read. Paid add-on |
| Bureau airport forecasts (TAF), [Iowa State](https://mesonet.agron.iastate.edu/request/taf.php) | Human-made rain, wind and visibility forecast | Archive starts 1996; Sydney coverage not confirmed | Read |

ACCESS-G test at Sydney Airport, 538 days: daily rain correlates 0.83 with the gauge, so it is real data. It is too wet, 6.0 mm a day against 3.8 measured, though that compares a 15 km grid square with one gauge.

## 3. What we could not find
- The Bureau app's radar nowcast, its Sydney 1.5 km model (ACCESS-C), Google Search's nowcast, or Rainbow. We found no public archive of any of them. This is a failed search, not proof that none exists.
- So **0 to 2 hours ahead has no archived opponent**. STEPS run on the radar archive stays the stand-in, and a logger is the only route to the real ones.

## 4. Recommendation
1. **0 to 2 h:** radar archive as truth, STEPS as opponent (years of data). The logger adds the real Bureau app and commercial forecasts over time.
2. **3 h to 7 days, against the Bureau:** the official forecast archive, 2015 to 2018. It is old, so beating it does not prove we beat today's Bureau.
3. **3 h to 7 days, against today's best:** ECMWF single runs and Google WeatherNext 3, 2024 to now. Google's data arrives 7 to 8 hours after each run starts, so score it only from when it was available.
4. Truth for 2 and 3: airport reports, plus the air quality stations if they check out. Daily gauges as the cross-check.
