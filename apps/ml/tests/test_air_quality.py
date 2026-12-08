import os
import sys
from unittest.mock import MagicMock, patch

import pandas as pd
from fastapi.testclient import TestClient

ML_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ML_DIR not in sys.path:
    sys.path.insert(0, ML_DIR)

from air_quality import (
    calculate_ispu,
    calculate_sub_ispu,
    fetch_and_clean_air_quality,
    get_aqi_category,
)
from haze_eta import backtest_haze_eta, estimate_haze_eta
from main import app
from recommendations import get_health_recommendation

client = TestClient(app)


def test_sub_ispu_calculation_and_breakpoint_gap():
    assert calculate_sub_ispu("pm2_5", 0.0) == 0
    assert calculate_sub_ispu("pm2_5", 15.5) == 50
    assert calculate_sub_ispu("pm2_5", 15.55) == 50
    assert calculate_sub_ispu("pm2_5", -5.0) == 0
    assert calculate_sub_ispu("pm2_5", None) == 0


def test_overall_ispu_critical_parameter():
    result = calculate_ispu(pm2_5=80.0, pm10=30.0, o3=40.0)
    assert result["Parameter_Kritis"] == "PM2.5"
    assert result["Kategori_ISPU"] == "tidak_sehat"
    assert 101 <= result["ISPU"] <= 200


def test_us_aqi_categories():
    assert get_aqi_category(35) == "good"
    assert get_aqi_category(85) == "moderate"
    assert get_aqi_category(125) == "sensitive"
    assert get_aqi_category(175) == "unhealthy"
    assert get_aqi_category(250) == "hazardous"
    assert get_aqi_category(350) == "hazardous"


def test_baseline_health_recommendation_uses_aqi_scale():
    # ISPU 120 tidak boleh menaikkan skala AQI 65 menjadi tidak_sehat_sensitif
    rec = get_health_recommendation(aqi=65, ispu=120)
    assert rec["source"] == "baseline_rules"
    assert rec["risk_level"] == "sedang"
    assert rec["us_aqi"] == 65
    assert rec["ispu"] == 120


@patch("air_quality.requests.get")
def test_fetch_returns_none_when_column_all_missing(mock_get):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "hourly": {
            "time": ["2026-12-03T10:00", "2026-12-03T11:00"],
            "pm2_5": [20.0, 22.0],
            "pm10": [35.0, 38.0],
            "carbon_dioxide": [None, None],
            "ozone": [50.0, 52.0],
            "us_aqi": [60, 62],
        }
    }
    mock_get.return_value = mock_response
    assert fetch_and_clean_air_quality(-6.2088, 106.8456) is None


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "atmoguard-ml"


@patch("requests.get")
def test_predict_endpoint_with_open_meteo_plus_3h_forecast(mock_get):
    now_utc = pd.Timestamp.now(tz="UTC").floor("h")
    now_str = now_utc.strftime("%Y-%m-%dT%H:%M")
    plus_3h_str = (now_utc + pd.Timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M")

    aq_payload = {
        "hourly": {
            "time": [now_str],
            "pm2_5": [25.0],
            "pm10": [40.0],
            "carbon_dioxide": [420.0],
            "ozone": [60.0],
            "us_aqi": [78],
        }
    }

    fc_payload = {
        "hourly": {
            "time": [now_str, plus_3h_str],
            "us_aqi": [78, 90],
        }
    }

    payloads = [aq_payload, fc_payload]

    def side_effect(*args, **kwargs):
        idx = min(mock_get.call_count - 1, len(payloads) - 1)
        res = MagicMock()
        res.status_code = 200
        res.raise_for_status.return_value = None
        res.json.return_value = payloads[idx]
        return res

    mock_get.side_effect = side_effect

    response = client.post(
        "/predict", json={"latitude": -6.2088, "longitude": 106.8456}
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["current"]["us_aqi"] == 78
    assert data["projection"] is not None
    assert data["projection"]["projected_aqi"] == 90
    assert data["projection"]["forecast_hours"] == 3


def test_haze_eta_approaching():
    res = estimate_haze_eta(
        target_lat=-6.2088,
        target_lon=106.8456,
        source_lat=-5.2088,
        source_lon=106.8456,
        wind_speed_kmh=20.0,
        wind_direction_deg=0.0,
    )
    assert res["status"] == "APPROACHING"
    assert 5.4 <= res["eta_hours"] <= 5.7
    assert res["confidence"] > 0.7
    assert "%" not in res["message"]


def test_haze_eta_not_approaching():
    res = estimate_haze_eta(
        target_lat=-6.2088,
        target_lon=106.8456,
        source_lat=-5.2088,
        source_lon=106.8456,
        wind_speed_kmh=20.0,
        wind_direction_deg=180.0,
    )
    assert res["status"] == "NOT_APPROACHING"
    assert res["eta_hours"] is None


def test_haze_eta_backtest():
    events = [
        {
            "target_lat": -6.2088,
            "target_lon": 106.8456,
            "source_lat": -5.2088,
            "source_lon": 106.8456,
            "wind_speed_kmh": 20.0,
            "wind_direction_deg": 0.0,
            "actual_eta_hours": 5.5,
        }
    ]
    report = backtest_haze_eta(events)
    assert report["detected_approaching"] == 1
    assert report["mae_hours"] < 0.2


@patch("haze_eta.requests.get")
def test_haze_eta_endpoint_mocked(mock_get):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "current": {
            "wind_speed_120m": 20.0,
            "wind_direction_120m": 0.0,
        }
    }
    mock_get.return_value = mock_response

    response = client.post(
        "/haze-eta",
        json={
            "target_latitude": -6.2088,
            "target_longitude": 106.8456,
            "source_latitude": -5.2088,
            "source_longitude": 106.8456,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "APPROACHING"
    assert data["eta_hours"] is not None
    assert mock_get.call_count == 1


def test_haze_eta_exceeds_24_hours():
    # Jarak ~5.500 km dengan angin 20 km/jam (> 24 jam) harus NOT_APPROACHING
    res = estimate_haze_eta(
        target_lat=0.0,
        target_lon=100.0,
        source_lat=0.0,
        source_lon=150.0,
        wind_speed_kmh=20.0,
        wind_direction_deg=90.0,
    )
    assert res["status"] == "NOT_APPROACHING"
    assert res["eta_hours"] is None
    assert res["message"] == "Asap tidak diproyeksikan tiba dalam 24 jam."


def test_haze_eta_invalid_coordinates():
    response = client.post(
        "/haze-eta",
        json={
            "target_latitude": 999,
            "target_longitude": 106.8456,
            "source_latitude": -5.2088,
            "source_longitude": 106.8456,
        },
    )
    assert response.status_code == 422


def test_haze_eta_close_hotspot():
    res = estimate_haze_eta(
        target_lat=0.0,
        target_lon=100.0,
        source_lat=0.0,
        source_lon=100.009,
        wind_speed_kmh=10.0,
        wind_direction_deg=135.0,
    )
    assert res["status"] == "APPROACHING"
    assert res["eta_hours"] == 0.0
    assert res["confidence"] == 0.5
    assert (
        res["message"] == "Titik panas berada sangat dekat. Asap bisa tiba kapan saja."
    )


@patch("notifications.projection_trigger._LOADED_MODEL", None)
@patch(
    "notifications.projection_trigger._fetch_open_meteo_aqi_forecast", return_value=120
)
def test_predict_and_trigger_warning_threshold(mock_forecast):
    from notifications.projection_trigger import predict_and_trigger

    current_data = {
        "AQI_US": 80,
        "PM2.5 (µg/m³)": 20.0,
        "PM10 (µg/m³)": 35.0,
        "O3 (µg/m³)": 40.0,
        "CO2 (ppm)": 420.0,
    }
    res = predict_and_trigger(
        lat=-6.2088,
        lon=106.8456,
        forecast_hours=3,
        threshold_aqi=100,
        current_data=current_data,
    )
    assert res is not None
    assert res["triggered"] is True
    assert res["alert_type"] == "WARNING_THRESHOLD"
    assert mock_forecast.call_count == 1


@patch("notifications.projection_trigger._LOADED_MODEL", None)
@patch(
    "notifications.projection_trigger._fetch_open_meteo_aqi_forecast", return_value=218
)
def test_predict_and_trigger_warning_worsening(mock_forecast):
    from notifications.projection_trigger import predict_and_trigger

    current_data = {
        "AQI_US": 177,
        "PM2.5 (µg/m³)": 70.0,
        "PM10 (µg/m³)": 90.0,
        "O3 (µg/m³)": 50.0,
        "CO2 (ppm)": 450.0,
    }
    res = predict_and_trigger(
        lat=-6.2088,
        lon=106.8456,
        forecast_hours=3,
        threshold_aqi=100,
        current_data=current_data,
    )
    assert res is not None
    assert res["triggered"] is True
    assert res["alert_type"] == "WARNING_WORSENING"
    assert mock_forecast.call_count == 1


@patch("notifications.projection_trigger._LOADED_MODEL", None)
@patch(
    "notifications.projection_trigger._fetch_open_meteo_aqi_forecast", return_value=100
)
def test_predict_and_trigger_rapid_spike(mock_forecast):
    from notifications.projection_trigger import predict_and_trigger

    current_data = {
        "AQI_US": 50,
        "PM2.5 (µg/m³)": 12.0,
        "PM10 (µg/m³)": 20.0,
        "O3 (µg/m³)": 30.0,
        "CO2 (ppm)": 410.0,
    }
    res = predict_and_trigger(
        lat=-6.2088,
        lon=106.8456,
        forecast_hours=3,
        threshold_aqi=150,
        current_data=current_data,
    )
    assert res is not None
    assert res["triggered"] is True
    assert res["alert_type"] == "ALERT_RAPID_SPIKE"
    assert mock_forecast.call_count == 1
