import os
import sys
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from haze_eta import estimate_haze_eta

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from air_quality import (
    calculate_ispu,
    fetch_and_clean_air_quality,
    get_aqi_category,
    get_coordinates_by_city,
)
from notifications.projection_trigger import is_model_loaded, predict_and_trigger
from recommendations import get_health_recommendation

app = FastAPI(
    title="AtmoGuard ML Service",
    description="API prediksi kualitas udara (US AQI & ISPU), proyeksi AQI +3 jam, dan rekomendasi kesehatan.",
    version="1.0.0",
)


class PredictRequest(BaseModel):
    latitude: float | None = Field(default=None, description="Koordinat lintang lokasi")
    longitude: float | None = Field(default=None, description="Koordinat bujur lokasi")
    city: str | None = Field(
        default=None,
        description="Nama kota (opsional jika latitude & longitude tidak diisi)",
    )
    forecast_hours: Literal[3] = Field(
        default=3, description="Horizon prediksi dalam jam (saat ini mendukung +3 jam)"
    )
    threshold_aqi: int = Field(
        default=100, ge=0, le=500, description="Ambang batas trigger notifikasi AQI"
    )


@app.get("/health")
def health_check():
    """Endpoint pengecekan status layanan dan ketersediaan model prakiraan AQI."""
    return {
        "status": "ok",
        "service": "atmoguard-ml",
        "model_loaded": is_model_loaded(),
    }


@app.post("/predict")
def predict_air_quality(req: PredictRequest):
    """Mengambil kondisi kualitas udara terkini, proyeksi +3 jam ke depan, dan rekomendasi baseline."""
    if req.latitude is not None and req.longitude is not None:
        lat, lon = req.latitude, req.longitude
    elif req.city:
        coords = get_coordinates_by_city(req.city)
        if coords is None:
            raise HTTPException(
                status_code=404, detail=f"Kota '{req.city}' tidak ditemukan."
            )
        lat, lon = coords
    else:
        raise HTTPException(
            status_code=422, detail="Isi latitude dan longitude, atau nama kota."
        )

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
        current_data=current_data,
    )

    recommendation = get_health_recommendation(
        aqi=current_aqi,
        ispu=ispu_info["ISPU"],
    )

    return {
        "location": {"latitude": lat, "longitude": lon, "city": req.city},
        "timestamp": current_data["Waktu"].isoformat(),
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


class HazeEtaRequest(BaseModel):
    target_latitude: float = Field(
        ..., ge=-90, le=90, description="Lintang lokasi pengguna"
    )
    target_longitude: float = Field(
        ..., ge=-180, le=180, description="Bujur lokasi pengguna"
    )
    source_latitude: float = Field(
        ..., ge=-90, le=90, description="Lintang titik panas/sumber asap"
    )
    source_longitude: float = Field(
        ..., ge=-180, le=180, description="Bujur titik panas/sumber asap"
    )
    wind_speed_kmh: float | None = Field(
        default=None, ge=0, description="Opsional: kecepatan angin manual (km/jam)"
    )
    wind_direction_deg: float | None = Field(
        default=None,
        ge=0,
        le=360,
        description="Opsional: arah datang angin (0-360 deg)",
    )


@app.post("/haze-eta")
def get_haze_eta(req: HazeEtaRequest):
    """Menghitung estimasi waktu kedatangan asap dari titik sumber ke lokasi pengguna."""
    result = estimate_haze_eta(
        target_lat=req.target_latitude,
        target_lon=req.target_longitude,
        source_lat=req.source_latitude,
        source_lon=req.source_longitude,
        wind_speed_kmh=req.wind_speed_kmh,
        wind_direction_deg=req.wind_direction_deg,
    )
    if result["status"] == "ERROR":
        raise HTTPException(status_code=502, detail=result["message"])
    return result
