import logging
import os
import sys

import joblib
import pandas as pd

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


def predict_and_trigger(
    lat: float,
    lon: float,
    forecast_hours: int = 3,
    threshold_aqi: int = 100,
    current_data: pd.Series | dict | None = None,
) -> dict | None:
    if _LOADED_MODEL is None:
        logger.warning(
            "Model MLR belum ditemukan di %s. Jalankan 'train_mlr.py' terlebih dahulu.",
            MODEL_PATH,
        )
        return None

    if current_data is None:
        current_data = fetch_and_clean_air_quality(lat, lon)
    if current_data is None:
        logger.error("Gagal mengambil data real-time untuk prediksi MLR.")
        return None

    input_data = pd.DataFrame(
        [
            {
                "pm2_5": current_data["PM2.5 (µg/m³)"],
                "pm10": current_data["PM10 (µg/m³)"],
                "carbon_dioxide": current_data["CO2 (ppm)"],
                "ozone": current_data["O3 (µg/m³)"],
                "us_aqi": current_data["AQI_US"],
            }
        ]
    )

    current_aqi = int(current_data["AQI_US"])
    projected_aqi = max(0, round(_LOADED_MODEL.predict(input_data)[0]))
    delta = round((projected_aqi - current_aqi) / forecast_hours, 2)

    ispu_info = calculate_ispu(
        current_data["PM2.5 (µg/m³)"],
        current_data["PM10 (µg/m³)"],
        current_data["O3 (µg/m³)"],
    )

    triggered = False
    alert_type = "NONE"
    message = "Kondisi udara stabil. Tidak ada notifikasi yang dipicu."

    if projected_aqi >= threshold_aqi and current_aqi < threshold_aqi:
        triggered = True
        alert_type = "WARNING_THRESHOLD"
        message = f"Kualitas udara diproyeksikan memburuk menembus AQI {projected_aqi}!"
    elif delta >= 15:
        triggered = True
        alert_type = "ALERT_RAPID_SPIKE"
        message = f"Terdeteksi lonjakan cepat (+{delta} poin/jam)!"

    logger.info(
        "MLR Prediction | Current AQI: %s | Projected (+%sh): %s | Delta: %s | Triggered: %s",
        current_aqi,
        forecast_hours,
        projected_aqi,
        delta,
        triggered,
    )

    return {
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
        print("\n=== HASIL PREDIKSI REAL-TIME (MLR) ===")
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
