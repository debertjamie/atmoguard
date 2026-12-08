import logging
import os
import sys
from datetime import timedelta

import joblib
import pandas as pd
import requests

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
ML_DIR = os.path.dirname(CURRENT_DIR)
if ML_DIR not in sys.path:
    sys.path.insert(0, ML_DIR)

from air_quality import calculate_ispu, fetch_and_clean_air_quality, get_user_location

logger = logging.getLogger(__name__)

MODEL_PATH = os.path.join(CURRENT_DIR, "mlr_aqi_model.pkl")
_LOADED_MODEL = joblib.load(MODEL_PATH) if os.path.exists(MODEL_PATH) else None


def is_model_loaded() -> bool:
    """Mengecek apakah model MLR sudah dimuat di memori."""
    return _LOADED_MODEL is not None


def _fetch_open_meteo_aqi_forecast(
    lat: float,
    lon: float,
    base_time: pd.Timestamp,
    forecast_hours: int,
) -> int | None:
    """Mengambil nilai forecast us_aqi bawaan Open-Meteo untuk +forecast_hours jam."""
    ts = pd.Timestamp(base_time)
    if ts.tzinfo is None:
        ts = ts.tz_localize("UTC")
    else:
        ts = ts.tz_convert("UTC")
    target_time = ts.floor("h") + timedelta(hours=forecast_hours)

    url = "https://air-quality-api.open-meteo.com/v1/air-quality"
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": ["us_aqi"],
        "timezone": "GMT",
    }
    try:
        res = requests.get(url, params=params, timeout=10)
        res.raise_for_status()
        hourly = res.json().get("hourly", {})
        times = hourly.get("time") or []
        aqi_values = hourly.get("us_aqi") or []
        if not times or not aqi_values or len(times) != len(aqi_values):
            return None

        df_fc = pd.DataFrame(
            {"time": pd.to_datetime(times, utc=True), "us_aqi": aqi_values}
        )
        df_fc = df_fc.dropna(subset=["us_aqi"]).sort_values("time")
        matched = df_fc[df_fc["time"] == target_time]
        if matched.empty:
            return None
        return max(0, round(float(matched.iloc[-1]["us_aqi"])))
    except (requests.RequestException, ValueError, KeyError, TypeError) as e:
        logger.warning("Gagal mengambil forecast us_aqi Open-Meteo: %s", e)
        return None


def predict_and_trigger(
    lat: float,
    lon: float,
    forecast_hours: int = 3,
    threshold_aqi: int = 100,
    current_data: pd.Series | dict | None = None,
) -> dict | None:
    """Menghitung proyeksi AQI (+forecast_hours jam) dan memicu notifikasi bila perlu."""
    if current_data is None:
        current_data = fetch_and_clean_air_quality(lat, lon)
    if current_data is None:
        logger.error("Gagal mengambil data real-time untuk prediksi AQI.")
        return None

    current_aqi = int(current_data["AQI_US"])
    pm2_5_val = float(current_data["PM2.5 (µg/m³)"])
    pm10_val = float(current_data["PM10 (µg/m³)"])
    o3_val = float(current_data["O3 (µg/m³)"])
    co2_val = float(current_data["CO2 (ppm)"])

    if _LOADED_MODEL is not None:
        input_data = pd.DataFrame(
            [
                {
                    "pm2_5": pm2_5_val,
                    "pm10": pm10_val,
                    "carbon_dioxide": co2_val,
                    "ozone": o3_val,
                    "us_aqi": current_aqi,
                }
            ]
        )
        projected_aqi = max(0, round(float(_LOADED_MODEL.predict(input_data)[0])))
        projection_source = "mlr_model"
    else:
        raw_time = (
            current_data.get("Waktu")
            if isinstance(current_data, dict)
            else (current_data.get("Waktu", None))
        )
        if raw_time is None or pd.isna(raw_time):
            raw_time = pd.Timestamp.now(tz="UTC").floor("h")
        projected_aqi = _fetch_open_meteo_aqi_forecast(
            lat=lat,
            lon=lon,
            base_time=pd.Timestamp(raw_time),
            forecast_hours=forecast_hours,
        )
        if projected_aqi is None:
            logger.warning(
                "Model MLR belum tersedia dan forecast +%sh Open-Meteo tidak ditemukan.",
                forecast_hours,
            )
            return None
        projection_source = "open_meteo_forecast"

    delta = round((projected_aqi - current_aqi) / forecast_hours, 2)

    ispu_info = calculate_ispu(pm2_5_val, pm10_val, o3_val)

    triggered = False
    alert_type = "NONE"
    message = (
        "Udara masih tidak sehat, tetapi tidak diperkirakan memburuk."
        if current_aqi >= threshold_aqi
        else "Kondisi udara stabil. Tidak ada notifikasi yang dipicu."
    )

    if projected_aqi >= threshold_aqi and current_aqi < threshold_aqi:
        triggered = True
        alert_type = "WARNING_THRESHOLD"
        message = f"Kualitas udara diproyeksikan memburuk menembus AQI {projected_aqi}!"
    elif current_aqi >= threshold_aqi and projected_aqi > current_aqi:
        triggered = True
        alert_type = "WARNING_WORSENING"
        message = "Udara sudah tidak sehat dan diperkirakan memburuk"
    elif delta >= 15:
        triggered = True
        alert_type = "ALERT_RAPID_SPIKE"
        message = f"Terdeteksi lonjakan cepat (+{delta} poin/jam)!"

    logger.info(
        "Projection (%s) | Current AQI: %s | Projected (+%sh): %s | Delta: %s | Triggered: %s",
        projection_source,
        current_aqi,
        forecast_hours,
        projected_aqi,
        delta,
        triggered,
    )

    return {
        "source": projection_source,
        "current_aqi": current_aqi,
        "current_ispu": ispu_info["ISPU"],
        "ispu_category": ispu_info["Kategori_ISPU"],
        "projected_aqi": projected_aqi,
        "forecast_hours": forecast_hours,
        "delta_per_hour": delta,
        "triggered": triggered,
        "alert_type": alert_type,
        "message": message,
    }


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    lat_val, lon_val = get_user_location()
    result = predict_and_trigger(lat_val, lon_val, forecast_hours=3, threshold_aqi=100)
    if result:
        print("\n=== HASIL PREDIKSI REAL-TIME ===")
        print(f"Sumber Proyeksi               : {result['source']}")
        print(f"AQI Saat Ini                  : {result['current_aqi']}")
        print(
            f"ISPU Saat Ini                 : {result['current_ispu']} ({result['ispu_category']})"
        )
        print(
            f"Proyeksi {result['forecast_hours']} Jam Ke Depan      : {result['projected_aqi']}"
        )
        print(f"Laju Perubahan (Delta/Jam)    : {result['delta_per_hour']:+} poin/jam")
        print("--------------------------------------")
        print(f"{'🔔' if result['triggered'] else '✅'} {result['message']}")
