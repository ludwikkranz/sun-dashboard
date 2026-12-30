# Is Sydney harder to forecast than Europe? (30 Dec 2026)

ECMWF's rain forecast, scored the same way at six airports: rain or no rain each hour, 1 Feb to 27 Dec 2026, against airport reports, corrected using the other months. Skill is the cut in Brier error against always giving the local average chance. 95% ranges resample whole weeks.

- Freshest run: Zurich 0.39, Frankfurt 0.35, London 0.34, Paris 0.33, Sydney 0.30, Perth 0.43.
- A day ahead: Zurich 0.32, London, Frankfurt and Paris 0.26, Sydney 0.20, Perth 0.34.
- Sydney minus the four-city European average: -0.05 (-0.12 to +0.01) on the freshest run, -0.08 (-0.14 to -0.01) a day ahead.
- Limits: one year, one global model, one point per city, yes/no rain. January is missing. It says nothing about each country's own local model or radar nowcast. Other cities are missing because Open-Meteo's daily limit ran out.

Run `fetch.py`, `score.py`, then `compare.py` (needs numpy and scikit-learn). Output is in `results.txt`. Warm and cool are October to March and April to September in Australia, the reverse in Europe.
