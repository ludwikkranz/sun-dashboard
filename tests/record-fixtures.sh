#!/usr/bin/env bash
# Records real API responses for the offline test suite. Re-run any time to refresh them.
set -euo pipefail
cd "$(dirname "$0")/fixtures"
LAT=-33.95; LON=151.257
curl -sf "https://api.open-meteo.com/v1/forecast?latitude=$LAT&longitude=$LON&cell_selection=nearest&timezone=Australia%2FSydney&timeformat=unixtime&wind_speed_unit=kmh&past_days=1&forecast_days=3&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,cloud_cover&hourly=temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant" -o weather.json
curl -sf "https://api.open-meteo.com/v1/forecast?latitude=-33.92&longitude=151.2&cell_selection=land&timezone=Australia%2FSydney&timeformat=unixtime&current=temperature_2m,apparent_temperature&daily=temperature_2m_max&forecast_days=1" -o inland.json
curl -sf "https://marine-api.open-meteo.com/v1/marine?latitude=$LAT&longitude=151.272&cell_selection=sea&timezone=Australia%2FSydney&timeformat=unixtime&past_days=1&forecast_days=3&current=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature,sea_level_height_msl&hourly=wave_height,swell_wave_height,swell_wave_period,swell_wave_direction,sea_level_height_msl,sea_surface_temperature" -o marine.json
curl -sf "https://api.rainviewer.com/public/weather-maps.json" -o radar.json
date +%s > recorded_at.txt
echo "recorded at $(date)"
