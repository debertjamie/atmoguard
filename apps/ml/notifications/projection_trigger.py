import os
import sys

import joblib
import pandas as pd

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    from air_quality import (
        calculate_ispu,
        fetch_and_clean_air_quality,
        get_user_location,
    )
except ImportError:
    from apps.ml.air_quality import (
        calculate_ispu,
        fetch_and_clean_air_quality,
        get_user_location,
    )


def predict_and_trigger(
    lat: float, lon: float, forecast_hours: int = 3, threshold_aqi: int = 100
) -> dict | None:
    model_path = os.path.join(os.path.dirname(__file__), "mlr_aqi_model.pkl")

    if not os.path.exists(model_path):
        print("⚠️ Model MLR belum ditemukan! Jalankan 'train_mlr.py' terlebih dahulu.")
        return None

    model = joblib.load(model_path)

    current_data = fetch_and_clean_air_quality(lat, lon)
    if current_data is None:
        print("Gagal mengambil data real-time.")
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
    projected_aqi = max(0, round(model.predict(input_data)[0]))
    delta = round((projected_aqi - current_aqi) / forecast_hours, 2)

    ispu_info = calculate_ispu(
        current_data["PM2.5 (µg/m³)"],
        current_data["PM10 (µg/m³)"],
        current_data["O3 (µg/m³)"],
    )

    # Logika Trigger Notifikasi (siap dipakai evaluate-alerts)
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

    print("\n=== HASIL PREDIKSI REAL-TIME (MLR) ===")
    print(f"AQI Saat Ini                  : {current_aqi}")
    print(
        f"ISPU Saat Ini                 : {ispu_info['ISPU']} ({ispu_info['Kategori_ISPU']})"
    )
    print(f"Proyeksi {forecast_hours} Jam Ke Depan      : {projected_aqi}")
    print(f"Laju Perubahan (Delta/Jam)    : {delta:+} poin/jam")
    print("--------------------------------------")
    print(f"{'🔔' if triggered else '✅'} {message}")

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
    lat, lon = get_user_location()
    predict_and_trigger(lat, lon, forecast_hours=3, threshold_aqi=100)
