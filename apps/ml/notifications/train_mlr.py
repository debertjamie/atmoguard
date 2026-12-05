import logging
import os
import sys
from datetime import UTC, datetime, timedelta

import joblib
import numpy as np
import pandas as pd
import requests
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
ML_DIR = os.path.dirname(CURRENT_DIR)
if ML_DIR not in sys.path:
    sys.path.insert(0, ML_DIR)

from air_quality import fetch_and_clean_air_quality

logger = logging.getLogger(__name__)

TRAINING_CITIES = [
    {"name": "Jakarta", "lat": -6.2088, "lon": 106.8456},
    {"name": "Surabaya", "lat": -7.2575, "lon": 112.7521},
    {"name": "Bandung", "lat": -6.9175, "lon": 107.6191},
    {"name": "Medan", "lat": 3.5952, "lon": 98.6722},
    {"name": "Makassar", "lat": -5.1477, "lon": 119.4327},
    {"name": "Denpasar", "lat": -8.6705, "lon": 115.2126},
]


def train_and_save_mlr_model(
    forecast_hours: int = 3,
    days_history: int = 60,
    cities: list[dict] | None = None,
) -> dict | None:
    """Melatih model MLR multi-kota dan memvalidasinya terhadap baseline persistence."""
    target_cities = cities or TRAINING_CITIES
    end_dt = datetime.now(UTC).date()
    start_dt = end_dt - timedelta(days=days_history)

    feature_cols = ["pm2_5", "pm10", "carbon_dioxide", "ozone", "us_aqi"]
    train_frames = []
    test_frames = []

    try:
        for city in target_cities:
            df = fetch_and_clean_air_quality(
                latitude=city["lat"],
                longitude=city["lon"],
                start_date=start_dt.isoformat(),
                end_date=end_dt.isoformat(),
                return_full_df=True,
            )
            if df is None or len(df) <= forecast_hours + 10:
                logger.warning(
                    "Data tidak mencukupi untuk kota %s, dilewati.", city["name"]
                )
                continue

            city_df = pd.DataFrame(
                {
                    "pm2_5": df["PM2.5 (µg/m³)"],
                    "pm10": df["PM10 (µg/m³)"],
                    "carbon_dioxide": df["CO2 (ppm)"],
                    "ozone": df["O3 (µg/m³)"],
                    "us_aqi": df["AQI_US"],
                }
            )
            city_df["target_aqi"] = city_df["us_aqi"].shift(-forecast_hours)
            city_df = city_df.dropna().reset_index(drop=True)

            # Time-series split 80% awal untuk train, 20% akhir untuk evaluasi per kota
            split_idx = int(len(city_df) * 0.8)
            train_frames.append(city_df.iloc[:split_idx])
            test_frames.append(city_df.iloc[split_idx:])

        if not train_frames or not test_frames:
            logger.error("Gagal mengumpulkan dataset pelatihan dari daftar kota.")
            return None

        train_all = pd.concat(train_frames, ignore_index=True)
        test_all = pd.concat(test_frames, ignore_index=True)

        x_train, y_train = train_all[feature_cols], train_all["target_aqi"]
        x_test, y_test = test_all[feature_cols], test_all["target_aqi"]

        model = LinearRegression()
        model.fit(x_train, y_train)

        y_pred = model.predict(x_test)
        baseline_pred = x_test["us_aqi"]  # Baseline: "AQI stays the same"

        mae_mlr = round(float(mean_absolute_error(y_test, y_pred)), 4)
        mae_baseline = round(float(mean_absolute_error(y_test, baseline_pred)), 4)
        rmse_mlr = round(float(np.sqrt(mean_squared_error(y_test, y_pred))), 4)
        r2_mlr = round(float(r2_score(y_test, y_pred)), 4)

        beats_baseline = mae_mlr < mae_baseline
        model_path = os.path.join(CURRENT_DIR, "mlr_aqi_model.pkl")

        if beats_baseline:
            joblib.dump(model, model_path)
            logger.info(
                "Model disimpan ke %s (MAE MLR %.4f < Baseline %.4f)",
                model_path,
                mae_mlr,
                mae_baseline,
            )
        else:
            logger.warning(
                "Model TIDAK disimpan karena MAE MLR (%.4f) >= Baseline persistence (%.4f).",
                mae_mlr,
                mae_baseline,
            )

        return {
            "model": model,
            "saved": beats_baseline,
            "cities": [c["name"] for c in target_cities],
            "period": f"{start_dt.isoformat()} to {end_dt.isoformat()} ({days_history} days)",
            "r2": r2_mlr,
            "mae": mae_mlr,
            "baseline_mae": mae_baseline,
            "rmse": rmse_mlr,
        }

    except (requests.RequestException, ValueError, KeyError, OSError) as e:
        logger.error("Gagal melatih model MLR: %s", e)
        return None


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    metrics = train_and_save_mlr_model(forecast_hours=3, days_history=60)
    if metrics:
        print("\n=== HASIL PELATIHAN MODEL MLR MULTI-KOTA ===")
        print(f"Kota         : {', '.join(metrics['cities'])}")
        print(f"Periode      : {metrics['period']}")
        print(f"R² Score     : {metrics['r2']}")
        print(f"MAE (MLR)    : {metrics['mae']}")
        print(f"MAE Baseline : {metrics['baseline_mae']} ('AQI stays the same')")
        print(f"RMSE (MLR)   : {metrics['rmse']}")
        print(f"Model Saved  : {metrics['saved']}")
