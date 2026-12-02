import os
import sys

from fastapi.testclient import TestClient

ML_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ML_DIR not in sys.path:
    sys.path.insert(0, ML_DIR)

from air_quality import calculate_ispu, calculate_sub_ispu, get_aqi_category
from main import app
from recommendations import get_health_recommendation

client = TestClient(app)


def test_sub_ispu_calculation():
    # Konsentrasi batas bawah dan atas kategori Baik PM2.5 (0 - 15.5 µg/m³ -> ISPU 0 - 50)
    assert calculate_sub_ispu("pm2_5", 0.0) == 0
    assert calculate_sub_ispu("pm2_5", 15.5) == 50
    # Konsentrasi negatif atau None harus kembali 0
    assert calculate_sub_ispu("pm2_5", -5.0) == 0
    assert calculate_sub_ispu("pm2_5", None) == 0


def test_overall_ispu_critical_parameter():
    # PM2.5 tinggi (kategori Tidak Sehat), PM10 & O3 rendah
    result = calculate_ispu(pm2_5=80.0, pm10=30.0, o3=40.0)
    assert result["Parameter_Kritis"] == "PM2.5"
    assert result["Kategori_ISPU"] == "Tidak Sehat"
    assert 101 <= result["ISPU"] <= 200


def test_us_aqi_categories():
    assert get_aqi_category(35) == "Baik (Good)"
    assert get_aqi_category(85) == "Sedang (Moderate)"
    assert get_aqi_category(125) == "Tidak Sehat bagi Kelompok Sensitif"
    assert get_aqi_category(175) == "Tidak Sehat (Unhealthy)"
    assert get_aqi_category(250) == "Sangat Tidak Sehat (Very Unhealthy)"
    assert get_aqi_category(350) == "Berbahaya (Hazardous)"


def test_baseline_health_recommendation_schema():
    rec = get_health_recommendation(aqi=160, ispu=140)
    assert rec["source"] == "baseline_rules"
    assert rec["us_aqi"] == 160
    assert rec["ispu"] == 140
    assert "outdoor_activity" in rec
    assert "mask" in rec
    assert "health_advice" in rec


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "atmoguard-ml"
