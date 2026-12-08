"""Melatih model prakiraan AQI +3 jam (gradient boosting yang menebak perubahan AQI).

Data: Open-Meteo air quality (CAMS, tersedia sejak Agustus 2022) dan cuaca ERA5 untuk 11 kota,
termasuk 5 kota rawan kabut asap. Model menebak perubahan AQI 3 jam ke depan, lalu prakiraan =
AQI sekarang + perubahan itu. Cara ini tetap bisa mengikuti AQI ekstrem saat kabut asap, yang tidak
bisa ditebak model pohon bila menebak nilai AQI langsung.

Validasi: 90 hari terakhir ditahan sebagai data uji. Model hanya disimpan bila lebih akurat daripada
tebakan "AQI tetap sama". Setelah lolos, model dilatih ulang dengan semua data lalu disimpan.

Jalankan dari apps/ml: python notifications/train_model.py
"""

import logging
import os
import sys
import time
from datetime import UTC, date, datetime, timedelta

import joblib
import numpy as np
import pandas as pd
import requests
from sklearn.ensemble import HistGradientBoostingRegressor

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
ML_DIR = os.path.dirname(CURRENT_DIR)
if ML_DIR not in sys.path:
    sys.path.insert(0, ML_DIR)

from notifications.features import (
    FEATURE_COLUMNS,
    HORIZON_HOURS,
    add_target,
    build_features,
)

logger = logging.getLogger(__name__)

MODEL_PATH = os.path.join(CURRENT_DIR, "aqi_model.pkl")
DATA_START = date(2022, 8, 5)
HOLDOUT_DAYS = 90

TRAINING_CITIES = [
    {"name": "Jakarta", "lat": -6.2088, "lon": 106.8456},
    {"name": "Surabaya", "lat": -7.2575, "lon": 112.7521},
    {"name": "Bandung", "lat": -6.9175, "lon": 107.6191},
    {"name": "Medan", "lat": 3.5952, "lon": 98.6722},
    {"name": "Makassar", "lat": -5.1477, "lon": 119.4327},
    {"name": "Denpasar", "lat": -8.6705, "lon": 115.2126},
    {"name": "Pekanbaru", "lat": 0.5071, "lon": 101.4478},
    {"name": "Palembang", "lat": -2.9761, "lon": 104.7754},
    {"name": "Jambi", "lat": -1.6101, "lon": 103.6131},
    {"name": "Pontianak", "lat": -0.0263, "lon": 109.3425},
    {"name": "Palangka Raya", "lat": -2.2136, "lon": 113.9108},
]


def new_model() -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(
        max_iter=300, learning_rate=0.05, max_leaf_nodes=31, random_state=0
    )


def _get_hourly(url: str, params: dict) -> dict:
    for attempt in range(5):
        try:
            res = requests.get(url, params=params, timeout=120)
            if res.status_code == 429:
                time.sleep(30 * (attempt + 1))
                continue
            res.raise_for_status()
            return res.json()["hourly"]
        except requests.ConnectionError:
            time.sleep(15 * (attempt + 1))
    raise RuntimeError(f"Gagal mengambil data dari {url}")


def fetch_city_history(lat: float, lon: float, start: date, end: date) -> pd.DataFrame:
    """Data per jam satu kota, diambil per tahun supaya permintaan tidak terlalu besar."""
    frames = []
    chunk_start = start
    while chunk_start <= end:
        chunk_end = min(date(chunk_start.year, 12, 31), end)
        common = {
            "latitude": lat,
            "longitude": lon,
            "timezone": "GMT",
            "start_date": chunk_start.isoformat(),
            "end_date": chunk_end.isoformat(),
        }
        aq = _get_hourly(
            "https://air-quality-api.open-meteo.com/v1/air-quality",
            {**common, "hourly": "pm2_5,pm10,ozone,us_aqi"},
        )
        wx = _get_hourly(
            "https://archive-api.open-meteo.com/v1/archive",
            {
                **common,
                "hourly": "wind_speed_10m,wind_direction_10m,relative_humidity_2m",
            },
        )
        frames.append(pd.DataFrame(aq).merge(pd.DataFrame(wx), on="time"))
        chunk_start = date(chunk_start.year + 1, 1, 1)
    return pd.concat(frames, ignore_index=True)


def build_dataset(cities: list[dict], start: date, end: date) -> pd.DataFrame:
    frames = []
    for city in cities:
        raw = fetch_city_history(city["lat"], city["lon"], start, end)
        df = add_target(build_features(raw)).dropna(
            subset=[*FEATURE_COLUMNS, "target_delta"]
        )
        df["city"] = city["name"]
        frames.append(df)
        logger.info("%s: %d baris", city["name"], len(df))
    return pd.concat(frames, ignore_index=True)


def evaluate(model, test: pd.DataFrame) -> dict:
    actual = test["us_aqi"] + test["target_delta"]
    predicted = test["us_aqi"] + model.predict(test[FEATURE_COLUMNS])
    return {
        "mae_model": round(float(np.abs(actual - predicted).mean()), 3),
        "mae_persistence": round(float(test["target_delta"].abs().mean()), 3),
    }


def train_and_save_model(cities: list[dict] | None = None) -> dict | None:
    # ERA5 tertinggal sekitar 5 hari, jadi data berhenti seminggu yang lalu.
    end = datetime.now(UTC).date() - timedelta(days=7)
    data = build_dataset(cities or TRAINING_CITIES, DATA_START, end)

    cutoff = pd.Timestamp(end - timedelta(days=HOLDOUT_DAYS), tz="UTC")
    # Jeda 3 jam supaya target data latih tidak jatuh di periode uji.
    train = data[data["time"] < cutoff - pd.Timedelta(hours=HORIZON_HOURS)]
    test = data[data["time"] >= cutoff]
    holdout = new_model().fit(train[FEATURE_COLUMNS], train["target_delta"])
    metrics = evaluate(holdout, test)
    beats = metrics["mae_model"] < metrics["mae_persistence"]

    result = {
        **metrics,
        "saved": beats,
        "cities": [c["name"] for c in (cities or TRAINING_CITIES)],
        "period": f"{DATA_START.isoformat()} to {end.isoformat()}",
        "holdout_days": HOLDOUT_DAYS,
    }
    if not beats:
        logger.warning("Model tidak disimpan: tidak lebih akurat daripada persistence.")
        return result

    final = new_model().fit(data[FEATURE_COLUMNS], data["target_delta"])
    joblib.dump(
        {
            "model": final,
            "features": FEATURE_COLUMNS,
            "horizon_hours": HORIZON_HOURS,
            "trained_until": end.isoformat(),
            "metrics": metrics,
        },
        MODEL_PATH,
    )
    logger.info("Model disimpan ke %s", MODEL_PATH)
    return result


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    out = train_and_save_model()
    if out:
        print("\n=== HASIL PELATIHAN MODEL AQI +3 JAM ===")
        print(f"Kota            : {', '.join(out['cities'])}")
        print(f"Periode data    : {out['period']}")
        print(f"Data uji        : {out['holdout_days']} hari terakhir")
        print(f"MAE model       : {out['mae_model']}")
        print(f"MAE persistence : {out['mae_persistence']} ('AQI tetap sama')")
        print(f"Model disimpan  : {out['saved']}")
