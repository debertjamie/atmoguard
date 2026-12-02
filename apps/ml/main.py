import os
import sys

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from air_quality import (
    calculate_ispu,
    fetch_and_clean_air_quality,
    get_aqi_category,
    get_coordinates_by_city,
)
from notifications.projection_trigger import predict_and_trigger
from recommendations import get_health_recommendation

app = FastAPI(
    title="AtmoGuard ML Service",
    description="API prediksi kualitas udara (US AQI & ISPU), proyeksi MLR, dan rekomendasi kesehatan.",
    version="1.0.0",
)


class PredictRequest(BaseModel):
    latitude: float | None = Field(default=None, description="Koordinat lintang lokasi")
    longitude: float | None = Field(default=None, description="Koordinat bujur lokasi")
    city: str | None = Field(
        default=None,
        description="Nama kota (opsional jika latitude & longitude tidak diisi)",
    )
    forecast_hours: int = Field(
        default=3, ge=1, le=24, description="Horizon prediksi dalam jam"
    )
    threshold_aqi: int = Field(
        default=100, ge=0, le=500, description="Ambang batas trigger notifikasi AQI"
    )


@app.get("/health")
def health_check():
    """Endpoint pengecekan status layanan dan ketersediaan model MLR."""
    model_path = os.path.join(CURRENT_DIR, "notifications", "mlr_aqi_model.pkl")
    return {
        "status": "ok",
        "service": "atmoguard-ml",
        "model_loaded": os.path.exists(model_path),
    }


@app.post("/predict")
def predict_air_quality(req: PredictRequest):
    """Mengambil kondisi kualitas udara terkini, proyeksi N jam ke depan, dan rekomendasi baseline."""
    if req.latitude is not None and req.longitude is not None:
        lat, lon = req.latitude, req.longitude
    elif req.city:
        lat, lon = get_coordinates_by_city(req.city)
    else:
        # Default ke Jakarta jika koordinat maupun nama kota tidak dikirim
        lat, lon = -6.2088, 106.8456

    current_data = fetch_and_clean_air_quality(latitude=lat, longitude=lon)
    if current_data is None:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil data kualitas udara dari Open-Meteo.",
        )

    current_aqi = int(current_data["AQI_US"])
    ispu_info = calculate_ispu(
        pm2_5=float(current_data["PM2.5 (µg/m³)"]),
        pm10=float(current_data["PM10 (µg/m³)"]),
        o3=float(current_data["O3 (µg/m³)"]),
    )

    projection = predict_and_trigger(
        lat=lat,
        lon=lon,
        forecast_hours=req.forecast_hours,
        threshold_aqi=req.threshold_aqi,
    )

    recommendation = get_health_recommendation(
        aqi=current_aqi,
        ispu=ispu_info["ISPU"],
    )

    return {
        "location": {"latitude": lat, "longitude": lon, "city": req.city},
        "timestamp": str(current_data["Waktu"]),
        "current": {
            "us_aqi": current_aqi,
            "us_aqi_category": get_aqi_category(current_aqi),
            "ispu": ispu_info["ISPU"],
            "ispu_category": ispu_info["Kategori_ISPU"],
            "critical_parameter": ispu_info["Parameter_Kritis"],
            "pollutants": {
                "pm2_5": float(current_data["PM2.5 (µg/m³)"]),
                "pm10": float(current_data["PM10 (µg/m³)"]),
                "co2": float(current_data["CO2 (ppm)"]),
                "o3": float(current_data["O3 (µg/m³)"]),
            },
        },
        "projection": projection,
        "recommendation": recommendation,
    }
