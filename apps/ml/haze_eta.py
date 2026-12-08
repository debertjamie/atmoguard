import logging
import math

import requests

logger = logging.getLogger(__name__)


def haversine_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Menghitung jarak permukaan bumi (km) antara dua koordinat."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def calculate_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Menghitung arah kompas (0-360 derajat) dari titik sumber (1) menuju target (2)."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dlambda = math.radians(lon2 - lon1)

    x = math.sin(dlambda) * math.cos(phi2)
    y = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(
        dlambda
    )
    bearing = math.degrees(math.atan2(x, y))
    return (bearing + 360.0) % 360.0


DIRECTIONS = [
    "utara",
    "timur laut",
    "timur",
    "tenggara",
    "selatan",
    "barat daya",
    "barat",
    "barat laut",
]


def compass_direction(bearing_deg: float) -> str:
    """Nama arah mata angin (8 arah) untuk sudut kompas 0-360 derajat."""
    return DIRECTIONS[round(bearing_deg / 45.0) % 8]


def fetch_current_wind(lat: float, lon: float) -> dict | None:
    """Mengambil kecepatan angin (km/jam) dan arah angin (derajat) pada 120m dalam UTC."""
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": ["wind_speed_120m", "wind_direction_120m"],
        "timezone": "GMT",
    }
    try:
        res = requests.get(url, params=params, timeout=10)
        res.raise_for_status()
        current = res.json().get("current", {})
        return {
            "wind_speed_kmh": float(current["wind_speed_120m"]),
            "wind_direction_deg": float(current["wind_direction_120m"]),
        }
    except (requests.RequestException, ValueError, KeyError, TypeError) as e:
        logger.error("Gagal mengambil data vektor angin Open-Meteo: %s", e)
        return None


def estimate_haze_eta(
    target_lat: float,
    target_lon: float,
    source_lat: float,
    source_lon: float,
    wind_speed_kmh: float | None = None,
    wind_direction_deg: float | None = None,
    max_angle_tolerance: float = 30.0,
) -> dict:
    """Menilai apakah asap dari titik sumber mengarah ke target, berdasarkan arah dan kecepatan angin.

    Pesan untuk pengguna hanya menyebut arah, tanpa jam. Uji pada 109 kejadian nyata (FIRMS 2023-2025,
    lihat eval_haze_eta.py) menunjukkan perkiraan jam tiba belum lebih akurat daripada angka tetap.
    `eta_hours` tetap dihitung untuk evaluasi, jangan ditampilkan ke pengguna.
    """
    if wind_speed_kmh is None or wind_direction_deg is None:
        wind = fetch_current_wind(source_lat, source_lon)
        if wind is None:
            return {
                "status": "ERROR",
                "message": "Gagal mengambil data vektor angin dari Open-Meteo.",
                "eta_hours": None,
                "confidence": 0.0,
            }
        wind_speed_kmh = wind["wind_speed_kmh"]
        wind_direction_deg = wind["wind_direction_deg"]

    distance_km = round(
        haversine_distance_km(source_lat, source_lon, target_lat, target_lon), 2
    )
    bearing_to_target = round(
        calculate_bearing(source_lat, source_lon, target_lat, target_lon), 1
    )
    # Arah titik api dilihat dari lokasi pengguna, untuk pesan.
    fire_direction = compass_direction(
        calculate_bearing(target_lat, target_lon, source_lat, source_lon)
    )

    if distance_km <= 10:
        return {
            "status": "APPROACHING",
            "distance_km": distance_km,
            "fire_direction": fire_direction,
            "eta_hours": 0.0,
            "confidence": 0.5,
            "message": "Titik panas berada sangat dekat. Asap bisa tiba kapan saja.",
        }

    # Arah gerak plume asap = arah datang angin + 180 derajat
    plume_direction = (wind_direction_deg + 180.0) % 360.0
    angle_diff = abs((plume_direction - bearing_to_target + 180.0) % 360.0 - 180.0)

    if (
        angle_diff > max_angle_tolerance
        or wind_speed_kmh <= 0.5
        or distance_km > wind_speed_kmh * math.cos(math.radians(angle_diff)) * 24
    ):
        return {
            "status": "NOT_APPROACHING",
            "eta_hours": None,
            "distance_km": round(distance_km, 2),
            "fire_direction": fire_direction,
            "confidence": 0.0,
            "message": "Asap tidak diproyeksikan tiba dalam 24 jam.",
        }

    alignment_factor = math.cos(math.radians(angle_diff))
    effective_speed_kmh = round(wind_speed_kmh * alignment_factor, 2)
    eta_hours = round(distance_km / effective_speed_kmh, 2)

    # Skor keyakinan internal: keselarasan sudut (60%) + kedekatan jarak skala max 300 km (40%)
    distance_factor = max(0.0, 1.0 - (distance_km / 300.0))
    confidence = round((0.6 * alignment_factor) + (0.4 * distance_factor), 2)

    return {
        "status": "APPROACHING",
        "distance_km": distance_km,
        "fire_direction": fire_direction,
        "bearing_to_target_deg": bearing_to_target,
        "plume_direction_deg": round(plume_direction, 1),
        "angle_deviation_deg": round(angle_diff, 1),
        "effective_speed_kmh": effective_speed_kmh,
        "eta_hours": eta_hours,
        "confidence": confidence,
        "message": (
            f"Ada titik api sekitar {round(distance_km)} km di arah {fire_direction} "
            "dan angin bertiup ke arah lokasimu. Asap mungkin sampai, "
            "tetapi waktunya belum bisa diperkirakan."
        ),
    }


def backtest_haze_eta(historical_events: list[dict]) -> dict:
    """Mengevaluasi akurasi prediksi Haze ETA terhadap kejadian historis (MAE dalam jam)."""
    errors = []
    matched = 0

    for event in historical_events:
        pred = estimate_haze_eta(
            target_lat=event["target_lat"],
            target_lon=event["target_lon"],
            source_lat=event["source_lat"],
            source_lon=event["source_lon"],
            wind_speed_kmh=event["wind_speed_kmh"],
            wind_direction_deg=event["wind_direction_deg"],
        )
        if pred["status"] == "APPROACHING" and pred["eta_hours"] is not None:
            matched += 1
            errors.append(abs(pred["eta_hours"] - event["actual_eta_hours"]))

    mae_hours = round(sum(errors) / len(errors), 2) if errors else None
    return {
        "total_events": len(historical_events),
        "detected_approaching": matched,
        "mae_hours": mae_hours,
    }
