# Sydney weather data for the benchmark (searched 30 Dec 2026)

**Tested** = downloaded and looked at. **Read** = from the provider's own pages; the files still need opening. Second pass the same day opened the Iowa State, NSW air quality and NCI sources.

## 1. What actually happened (source of truth)
| Data | What it logs | Period | Status |
|---|---|---|---|
| Terrey Hills radar, [NCI](https://thredds.nci.org.au/thredds/catalog/rq0/71/catalog.html) | Rain echo about every 1 km, every 5 min. Not a direct rain measurement | 2009 to yesterday | Used in the pilot |
| Airport reports (METAR), [Iowa State archive](https://mesonet.agron.iastate.edu/request/download.phtml?network=AU__ASOS) | Sydney Airport: wind, gusts, temperature, pressure, visibility, present weather. Half-hourly in the 2006 sample and later, roughly hourly in 2000 and 2004 | Sep 1943 to now, sparser before 2000 | Tested. See checks below |
| Same reports in [NOAA hourly files](https://noaa-global-hourly-pds.s3.amazonaws.com/) | As above, plus about 20 stations hourly (wind, temperature; rain mostly as 6 h and 24 h totals) | Airport checked 2006 to 24 Aug 2025, where the files stop | Tested |
| Daily gauges, [NOAA GHCN](https://noaa-ghcn-pds.s3.amazonaws.com/) | Rain per day (9am to 9am) | Randwick 1888 to Dec 2026, Sydney Airport 1929 to Dec 2026, Canterbury 1995 to Dec 2026, Centennial Park 1900 to Jul 2026 | Tested |
| [NSW air quality stations](https://data.airquality.nsw.gov.au/api/Data/get_SiteDetails) | Hourly rain, wind speed and direction. No key needed ([guide](https://www.environment.nsw.gov.au/sites/default/files/air-quality-application-programming-interface-user-guide-210346.pdf)) | Randwick: rain 30 Jun 2022 to now, wind in every sample from 2000 to now | Tested. **Rain reads low before mid-2025** |
| Bureau one-minute station data | Everything, each minute | Archive exists; price and terms not found | Ask the Bureau |

Checks on the 2024 NOAA files:
- Hourly wind is near complete at Sydney Airport, Bankstown, Canterbury, Olympic Park, Terrey Hills and Richmond.
- Little Bay, closest to Maroubra, is patchy (2,032 hourly reports in 2024) and has no rain.
- Rain codes in the airport reports are patchy in NOAA's copy: 7,837 reports in 2023, 6,634 in 2024, almost none before 2021 and none in 2025. Richmond has them 2018 to 2024.
- Where present they agree with the daily gauge: within 1 mm on 590 of 639 days in 2023-24. Totals run low because reports are missing.

Checks on the Iowa State airport reports (one to four sample months a year):
- Hourly coverage is 97% or better in most samples from 2006, but only 44% to 80% in the samples from Aug 2015 to Mar 2017. Some reports in between are missing.
- Rain codes (rain in the last 10 min and since 9am) are regular from Jan 2023 to Oct 2024 only, on roughly 25% to 60% of reports. A few appear in 2022. There are none in the samples from Nov 2024 to Nov 2026. So this is not a source of measured rain for other years, only of "rain reported or not".

Checks on Randwick air quality station (site 33), Jul 2022 to Dec 2026, against the daily gauge at Randwick Bowling Club, about 2.5 km away:
- Hours are nearly complete for rain. Wind has gaps, the biggest from Nov 2025 to Mar 2026.
- Timing is right: daily totals correlate 0.94 when the day ends at 9am standard time.
- Totals are too low: 62% of the gauge in 2022 to 2024 combined, 87% in 2025, 92% in 2026. The jump comes around Jul 2025. Use it for when it rained, and scale or avoid it for how much before then.
- Rozelle and Richmond also had rain in the Mar 2021 sample, Liverpool from the Mar 2023 one. Earlwood has wind only. None of these were checked against a gauge.

## 2. What was forecast (archives to score against)
| Forecast | What is archived | Period | Status |
|---|---|---|---|
| **Bureau Sydney model, ACCESS-C** (1.5 km), [NCI](https://thredds.nci.org.au/thredds/catalog/wr45/ops_aps3/access-sy/1/catalog.html) | Hourly rain, wind, gusts, simulated radar and about 70 other surface fields. 4 runs a day kept whole, 36 h ahead (42 h for the 18 UTC run), so lead time is exact. Single points can be pulled without downloading the grid. CC BY 4.0 | 25 Sep 2020 to 20 Sep 2023, plus 15-17 May 2024 | **Tested** |
| **Bureau global model, ACCESS-G**, [NCI](https://thredds.nci.org.au/thredds/catalog/wr45/ops_aps3/access-g/1/catalog.html) | Same layout, about 12 km. 240 hours ahead from the 00 and 12 UTC runs, 84 from the others. CC BY 4.0 | 25 Sep 2020 to 26 Jun 2025, with odd days missing | Files opened, rain not scored |
| **Bureau official forecast**, data.gov.au ([2015-16](https://www.data.gov.au/data/dataset/weather-forecasting-verification-data-2015-05-to-2016-04), [2016-17](https://data.gov.au/data/dataset/0bfba2bc-2042-4ae3-91a1-17e4414e4391), [2017-18](https://data.gov.au/data/dataset/82e2ab28-5437-456f-aca2-fd23ce41cd37)) | About 500 stations, up to 7 days ahead. 3-hourly chance and amount of rain, hourly temperature, wind in 2017-18. Matching hourly observations included | May 2015 to Apr 2018 | **Not opened: data.gov.au is offline**, and says it returns 9am 4 Jan 2027. The columns come from the [2016-17 brochure](https://data.gov.au/data/dataset/0bfba2bc-2042-4ae3-91a1-17e4414e4391/resource/25c70326-8ca9-4e7d-a185-27e4b694ca9f/download/etadatabrochurefinal2017.pdf); Sydney stations not confirmed. The licence is stated inconsistently |
| **Bureau global model, ACCESS-G**, [Open-Meteo](https://open-meteo.com/en/docs/bom-api) | Hourly rain, wind, temperature on a roughly 15 km grid. Runs are stitched together, so lead time is not separable | 1 Jan 2024 to Jun 2025, then the Bureau stopped the feed | Tested |
| **Google WeatherNext 3**, [Google](https://developers.google.com/weathernext/guides/faq) | Hourly rain, 10 km grid, up to 15 days, many possible outcomes | 2024 to now (one page says 2024-25 is still being filled in) | Read. Needs a free request form. Not the same product as Google Search's MetNet nowcast |
| Google WeatherNext 2 | 6-hourly rain, 25 km | 2022 to now | Read, same form |
| ECMWF, single runs, [Open-Meteo](https://open-meteo.com/en/docs/single-runs-api) | Each run kept whole, so lead time is exact | Mar 2024 to now. Most other models from Apr 2026 | Read |
| About 11 global models, 1 to 7 days ahead, [Open-Meteo](https://open-meteo.com/en/docs/previous-runs-api) | Hourly rain and wind, by days ahead | Mostly Jan 2024 to now | Used in the model test |
| ECMWF, GraphCast, Pangu, GenCast and others, WeatherBench 2 | 6 h or 12 h steps on a coarse grid | ECMWF 2016 to 2022 | Listed, files not opened |
| GFS (US), [NOAA](https://noaa-gfs-bdp-pds.s3.amazonaws.com/) | Every run, raw files | 2021 to now | Listed, files not opened |
| OpenWeather [bulk history](https://openweathermap.org/api/history-forecast-bulk.md) | Hourly rain and chance of rain, 16 days ahead, 4 runs a day | Oct 2017 to now | Read. Paid, price not shown |
| Visual Crossing [historical forecasts](https://www.visualcrossing.com/resources/documentation/weather-api/historical-forecast-api/) | Past forecasts by day | Start not stated | Read. Paid add-on |
| Bureau airport forecasts (TAF), [Iowa State](https://mesonet.agron.iastate.edu/request/taf.php) | Human-made rain, wind and visibility forecast | None for Sydney | Tested: no YSSY in any sampled year from 1996 to 2026. Melbourne and Heathrow are empty too, while US airports work. Ogimet returned an empty page, so it is unresolved |

ACCESS-G test at Sydney Airport, 538 days: daily rain correlates 0.83 with the gauge, so it is real data. It is too wet, 6.0 mm a day against 3.8 measured, though that compares a 15 km grid square with one gauge.

ACCESS-C test at Sydney Airport, 267 days (every 4th day, Oct 2020 to Sep 2023), 18 UTC run, hours 5 to 29, against the daily gauge: correlation 0.68, 3.7 mm a day against 4.4 measured. Of 88 days with 1 mm or more it caught 61, with 22 false alarms. Shifting the days by one drops the correlation to 0.36, so the dates line up. 4 of 271 runs were missing or failed. Runs are not all complete: one sampled run held 12 hours instead of 42.

## 3. What we could not find
- The Bureau app's radar nowcast, Google Search's nowcast, or Rainbow. We found no public archive of any of them. This is a failed search, not proof that none exists. NCI's searchable catalogue was down, so only its file server was browsed.
- So **0 to 2 hours ahead has no archived nowcast to beat**. ACCESS-C gives hourly rain for those hours, but a run is published some hours after it starts (the one file checked was stamped 5 h after), so it is a baseline, not a nowcast. STEPS run on the radar archive stays the stand-in, and a logger is the only route to the real ones.

## 4. Recommendation
1. **0 to 2 h:** radar archive as truth, STEPS as opponent (years of data). The logger adds the real Bureau app and commercial forecasts over time.
2. **Hours to 1.5 days, against the Bureau:** ACCESS-C at NCI, three full years, 2020 to 2023. Count lead time from when a run was available, not when it started. ACCESS-G covers longer leads. The 2015 to 2018 official forecast adds the human-edited product, once data.gov.au is back.
3. **3 h to 7 days, against today's best:** ECMWF single runs and Google WeatherNext 3, 2024 to now. Google's data arrives 7 to 8 hours after each run starts, so score it only from when it was available.
4. Truth for 2 and 3: radar for hourly rain, scaled by the daily gauges, because no open source gives good hourly rain amounts for all of 2020 to 2023. Airport reports for wind and for rain or no rain. Randwick's hourly rain from Jul 2025.
