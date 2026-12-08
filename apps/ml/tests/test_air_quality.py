import os
import sys
from unittest.mock import MagicMock, patch

import pandas as pd
import pytest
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
from eval_haze_eta import evaluate
from haze_eta import backtest_haze_eta, compass_direction, estimate_haze_eta
from main import app
from notifications.features import FEATURE_COLUMNS, add_target, build_features
from notifications.projection_trigger import predict_and_trigger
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


def test_predict_without_location_is_rejected():
    assert client.post("/predict", json={}).status_code == 422


@patch("requests.get")
def test_predict_unknown_city_is_not_replaced_by_another_city(mock_get):
    mock_get.return_value.json.return_value = {}
    response = client.post("/predict", json={"city": "Kota Tidak Ada"})
    assert response.status_code == 404


@patch("notifications.projection_trigger._LOADED_MODEL", None)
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
    # Pesan hanya menyebut arah, tanpa jam tiba.
    assert res["fire_direction"] == "utara"
    assert "arah utara" in res["message"] and "jam" not in res["message"]
    assert "estimated_arrival_utc" not in res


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
            # Backend mengirim null bila tidak ada angin manual, jadi angin diambil dari Open-Meteo.
            "wind_speed_kmh": None,
            "wind_direction_deg": None,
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


def _current(aqi: int) -> dict:
    # Tanpa "Waktu", sekaligus menguji waktu dasar jatuh ke jam sekarang.
    return {
        "AQI_US": aqi,
        "PM2.5 (µg/m³)": 40.0,
        "PM10 (µg/m³)": 60.0,
        "O3 (µg/m³)": 50.0,
        "CO2 (ppm)": 420.0,
    }


@pytest.mark.parametrize(
    ("current", "projected", "threshold", "alert_type"),
    [
        (80, 120, 100, "WARNING_THRESHOLD"),
        (177, 218, 100, "WARNING_WORSENING"),
        (50, 100, 150, "ALERT_RAPID_SPIKE"),
        (180, 170, 100, "NONE"),
        (60, 65, 100, "NONE"),
    ],
)
def test_predict_and_trigger_alert_types(current, projected, threshold, alert_type):
    with (
        patch("notifications.projection_trigger._LOADED_MODEL", None),
        patch(
            "notifications.projection_trigger._fetch_open_meteo_aqi_forecast",
            return_value=projected,
        ),
    ):
        res = predict_and_trigger(
            0.0, 100.0, threshold_aqi=threshold, current_data=_current(current)
        )
    assert res is not None
    assert res["alert_type"] == alert_type
    assert res["triggered"] == (alert_type != "NONE")
    if current >= threshold and alert_type == "NONE":
        assert "stabil" not in res["message"]


def _hours(
    n: int, aqi_start: int = 60, end: pd.Timestamp | None = None
) -> pd.DataFrame:
    end = end if end is not None else pd.Timestamp.now(tz="UTC").floor("h")
    times = pd.date_range(end=end, periods=n, freq="h")
    return pd.DataFrame(
        {
            "time": times.strftime("%Y-%m-%dT%H:%M"),
            "pm2_5": [20.0 + i for i in range(n)],
            "pm10": 30.0,
            "ozone": 40.0,
            "us_aqi": [aqi_start + 2 * i for i in range(n)],
            "wind_speed_10m": 10.0,
            "wind_direction_10m": 90.0,
            "relative_humidity_2m": 80.0,
        }
    )


def test_build_features_uses_real_previous_hours():
    raw = _hours(8, end=pd.Timestamp("2026-09-01T05:00", tz="UTC"))
    raw = raw.drop(index=3)  # satu jam hilang
    df = build_features(raw)
    assert len(df) == 8  # jam yang hilang tetap ada sebagai baris kosong
    last = df.iloc[-1]
    assert last["aqi_lag1"] == 72 and last["aqi_lag6"] == 62
    assert pd.isna(
        df.iloc[4]["aqi_lag1"]
    )  # jam sebelumnya hilang, bukan diambil dari dua jam lalu
    assert last["aqi_diff3"] == 6
    # 05.00 UTC = 12.00 WIB, angin dari timur (90 derajat) masuk seluruhnya ke komponen u.
    assert abs(last["hour_cos"] - (-1.0)) < 1e-9
    assert abs(last["wind_u"] - 10.0) < 1e-9 and abs(last["wind_v"]) < 1e-9
    assert add_target(df).iloc[-4]["target_delta"] == 6


class _FixedDelta:
    def predict(self, x):
        assert list(x.columns) == FEATURE_COLUMNS
        return [12.0] * len(x)


_CURRENT = {
    "AQI_US": 74,
    "PM2.5 (µg/m³)": 27.0,
    "PM10 (µg/m³)": 30.0,
    "O3 (µg/m³)": 40.0,
}


def test_predict_and_trigger_uses_model_change_on_top_of_current_aqi():
    bundle = {"model": _FixedDelta(), "horizon_hours": 3}
    with (
        patch("notifications.projection_trigger._LOADED_MODEL", bundle),
        patch(
            "notifications.projection_trigger._fetch_recent_hours",
            return_value=_hours(8),
        ),
        patch(
            "notifications.projection_trigger._fetch_open_meteo_aqi_forecast"
        ) as cams,
    ):
        res = predict_and_trigger(0.0, 100.0, threshold_aqi=150, current_data=_CURRENT)
    assert res["source"] == "gbm_model"
    assert (
        res["projected_aqi"] == 74 + 12
    )  # AQI jam terakhir 74, ditambah perubahan dari model
    cams.assert_not_called()


def test_predict_and_trigger_falls_back_to_cams_without_full_history():
    bundle = {"model": _FixedDelta(), "horizon_hours": 3}
    with (
        patch("notifications.projection_trigger._LOADED_MODEL", bundle),
        patch(
            "notifications.projection_trigger._fetch_recent_hours",
            return_value=_hours(3),
        ),
        patch(
            "notifications.projection_trigger._fetch_open_meteo_aqi_forecast",
            return_value=95,
        ),
    ):
        res = predict_and_trigger(0.0, 100.0, threshold_aqi=150, current_data=_CURRENT)
    assert res["source"] == "open_meteo_forecast"
    assert res["projected_aqi"] == 95


def test_compass_direction():
    assert compass_direction(0) == "utara"
    assert compass_direction(135) == "tenggara"
    assert compass_direction(350) == "utara"


def test_eval_haze_eta_counts_direction_and_eta():
    base = {"city": "Uji", "target_lat": -6.2088, "target_lon": 106.8456}
    north = {"source_lat": -5.2088, "source_lon": 106.8456, "wind_speed_kmh": 20.0}
    events = pd.DataFrame(
        [
            # Angin dari utara: asap mendekat (perkiraan sekitar 5,6 jam), dan memang tiba 4 jam kemudian.
            {**base, **north, "wind_direction_deg": 0.0, "observed_eta_hours": 4.0},
            # Angin dari selatan: tidak mendekat, dan memang tidak tiba.
            {
                **base,
                **north,
                "wind_direction_deg": 180.0,
                "observed_eta_hours": float("nan"),
            },
            # Tidak mendekat menurut model, tapi ternyata tiba.
            {**base, **north, "wind_direction_deg": 180.0, "observed_eta_hours": 2.0},
        ]
    )
    out = evaluate(events)
    assert out["events"] == 3
    assert out["direction"]["approaching_count"] == 1
    assert out["direction"]["arrival_rate_when_approaching"] == 1.0
    assert out["direction"]["arrival_rate_when_not_approaching"] == 0.5
    assert out["direction"]["recall"] == 0.5
    assert out["eta_hours_not_shown_to_users"]["pairs"] == 1
    assert 1.4 <= out["eta_hours_not_shown_to_users"]["mae"] <= 1.7
