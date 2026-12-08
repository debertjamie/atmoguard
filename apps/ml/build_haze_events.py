"""Membuat daftar kejadian kabut asap nyata untuk menguji haze ETA (hasilnya data/haze_events.csv).

Sumber:
- Titik api: arsip tahunan NASA FIRMS VIIRS SNPP untuk Indonesia, misalnya
  https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/2023/viirs-snpp_2023_Indonesia.csv
- PM2.5 per jam di kota tujuan: Open-Meteo air quality (model CAMS, tersedia sejak Agustus 2022).
- Angin 100 m di lokasi titik api: Open-Meteo archive (ERA5).

Cara memilih kejadian (otomatis, tidak dipilih tangan), untuk setiap kota rawan asap:
1. Titik api berkeyakinan tinggi pada Juli sampai Oktober, berjarak 50 sampai 300 km dari kota.
2. Dikelompokkan per lintasan satelit dan sel 0,25 derajat. Kelompok harus punya minimal 5 titik
   dan total FRP minimal 50 MW. Per kota per hari diambil kelompok dengan FRP terbesar.
3. Asap dianggap tiba pada jam pertama dalam 24 jam ketika PM2.5 kota mencapai
   max(1,5 x rata-rata 6 jam sebelumnya, rata-rata + 15, 35,5 ug/m3). Kosong bila tidak pernah.

Jalankan dari apps/ml: python build_haze_events.py <folder berisi CSV FIRMS>
"""

import math
import os
import sys
import time

import numpy as np
import pandas as pd
import requests

from haze_eta import haversine_distance_km

CITIES = {
    "Pekanbaru": (0.5071, 101.4478),
    "Palembang": (-2.9761, 104.7754),
    "Jambi": (-1.6101, 103.6131),
    "Pontianak": (-0.0263, 109.3425),
    "Palangka Raya": (-2.2136, 113.9108),
}
SEASON_MONTHS = [7, 8, 9, 10]
MIN_KM, MAX_KM = 50, 300
CELL_DEG = 0.25
MIN_SPOTS, MIN_FRP = 5, 50.0
WINDOW_HOURS = 24
OUTPUT = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "data", "haze_events.csv"
)


def get_hourly(url: str, params: dict) -> pd.DataFrame:
    for attempt in range(6):
        try:
            res = requests.get(url, params=params, timeout=60)
            if res.status_code == 429:
                time.sleep(30 * (attempt + 1))
                continue
            res.raise_for_status()
            df = pd.DataFrame(res.json()["hourly"])
            df["time"] = pd.to_datetime(df["time"], utc=True)
            return df.set_index("time")
        except requests.ConnectionError:
            time.sleep(15 * (attempt + 1))
    raise RuntimeError(f"Gagal mengambil data dari {url}")


def season_params(lat: float, lon: float, year: int) -> dict:
    return {
        "latitude": lat,
        "longitude": lon,
        "timezone": "GMT",
        "start_date": f"{year}-07-01",
        "end_date": f"{year}-11-01",
    }


def load_fires(firms_dir: str) -> pd.DataFrame:
    fires = pd.concat(
        pd.read_csv(os.path.join(firms_dir, f), dtype={"acq_time": str})
        for f in sorted(os.listdir(firms_dir))
        if f.endswith(".csv")
    )
    fires = fires[(fires["confidence"] == "h") & (fires["type"] == 0)].copy()
    fires["detected"] = pd.to_datetime(
        fires["acq_date"] + " " + fires["acq_time"].str.zfill(4),
        format="%Y-%m-%d %H%M",
        utc=True,
    )
    fires = fires[fires["detected"].dt.month.isin(SEASON_MONTHS)]
    # Data satelit baru bisa dipakai setelah lintasan, jadi dibulatkan ke jam berikutnya.
    fires["t0"] = fires["detected"].dt.ceil("h")
    fires["cell_lat"] = (fires["latitude"] / CELL_DEG).round() * CELL_DEG
    fires["cell_lon"] = (fires["longitude"] / CELL_DEG).round() * CELL_DEG
    return fires


def candidate_events(fires: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for city, (clat, clon) in CITIES.items():
        dist = np.array(
            [
                haversine_distance_km(clat, clon, a, b)
                for a, b in zip(fires["latitude"], fires["longitude"], strict=True)
            ]
        )
        near = fires[(dist >= MIN_KM) & (dist <= MAX_KM)]
        groups = (
            near.groupby(["t0", "cell_lat", "cell_lon"])
            .agg(
                spots=("frp", "size"),
                frp=("frp", "sum"),
                source_lat=("latitude", "mean"),
                source_lon=("longitude", "mean"),
            )
            .reset_index()
        )
        groups = groups[(groups["spots"] >= MIN_SPOTS) & (groups["frp"] >= MIN_FRP)]
        groups["day"] = groups["t0"].dt.date
        best = groups.sort_values("frp", ascending=False).drop_duplicates("day")
        best = best.drop(columns="day").assign(
            city=city, target_lat=clat, target_lon=clon
        )
        rows.append(best)
    return pd.concat(rows, ignore_index=True)


def observed_arrival(pm25: pd.Series, t0: pd.Timestamp) -> tuple[float, float] | None:
    """(PM2.5 rata-rata 6 jam sebelumnya, jam tiba). Jam tiba NaN bila tidak tiba dalam 24 jam."""
    before = pm25.loc[t0 - pd.Timedelta(hours=6) : t0 - pd.Timedelta(hours=1)]
    after = pm25.loc[t0 + pd.Timedelta(hours=1) : t0 + pd.Timedelta(hours=WINDOW_HOURS)]
    if len(before) < 6 or len(after) < WINDOW_HOURS:
        return None
    if before.isna().any() or after.isna().any():
        return None
    base = float(before.mean())
    hit = after[after >= max(base * 1.5, base + 15.0, 35.5)]
    eta = math.nan if hit.empty else (hit.index[0] - t0) / pd.Timedelta(hours=1)
    return base, eta


def build(firms_dir: str) -> pd.DataFrame:
    events = candidate_events(load_fires(firms_dir))
    years = sorted(events["t0"].dt.year.unique())

    pm25 = {
        city: pd.concat(
            get_hourly(
                "https://air-quality-api.open-meteo.com/v1/air-quality",
                {**season_params(lat, lon, int(y)), "hourly": "pm2_5"},
            )["pm2_5"]
            for y in years
        ).sort_index()
        for city, (lat, lon) in CITIES.items()
    }

    winds: dict[tuple, pd.DataFrame] = {}
    rows = []
    for _, e in events.iterrows():
        arrival = observed_arrival(pm25[e["city"]], e["t0"])
        if arrival is None:
            continue
        key = (e["cell_lat"], e["cell_lon"], e["t0"].year)
        if key not in winds:
            winds[key] = get_hourly(
                "https://archive-api.open-meteo.com/v1/archive",
                {
                    **season_params(key[0], key[1], key[2]),
                    "hourly": "wind_speed_100m,wind_direction_100m",
                },
            )
        wind = winds[key].loc[e["t0"]]
        rows.append(
            {
                "city": e["city"],
                "target_lat": e["target_lat"],
                "target_lon": e["target_lon"],
                "detected_at_utc": e["t0"].strftime("%Y-%m-%dT%H:%M:%SZ"),
                "source_lat": round(e["source_lat"], 4),
                "source_lon": round(e["source_lon"], 4),
                "hotspots": int(e["spots"]),
                "frp_mw": round(e["frp"], 1),
                "wind_speed_kmh": float(wind["wind_speed_100m"]),
                "wind_direction_deg": float(wind["wind_direction_100m"]),
                "baseline_pm25": round(arrival[0], 1),
                "observed_eta_hours": arrival[1],
            }
        )
    return pd.DataFrame(rows).sort_values(["detected_at_utc", "city"])


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Pakai: python build_haze_events.py <folder CSV FIRMS>")
    out = build(sys.argv[1])
    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
    out.to_csv(OUTPUT, index=False)
    print(f"{len(out)} kejadian disimpan ke {OUTPUT}")
