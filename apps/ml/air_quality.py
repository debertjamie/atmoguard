import logging
import math

import pandas as pd
import requests

logger = logging.getLogger(__name__)

# ==========================================
# 1. KATEGORI US AQI & KONVERSI ISPU
# ==========================================


def get_aqi_category(aqi_value: int) -> str:
    """Menentukan enum kategori kualitas udara berdasarkan nilai US AQI."""
    if aqi_value <= 50:
        return "baik"
    if aqi_value <= 100:
        return "sedang"
    if aqi_value <= 150:
        return "tidak_sehat_sensitif"
    if aqi_value <= 200:
        return "tidak_sehat"
    if aqi_value <= 300:
        return "sangat_tidak_sehat"
    return "berbahaya"


ISPU_BREAKPOINTS = {
    "pm2_5": [
        (0.0, 15.5, 0, 50),
        (15.6, 55.4, 51, 100),
        (55.5, 150.4, 101, 200),
        (150.5, 250.4, 201, 300),
        (250.5, 500.0, 301, 500),
    ],
    "pm10": [
        (0.0, 50.0, 0, 50),
        (50.1, 150.0, 51, 100),
        (150.1, 350.0, 101, 200),
        (350.1, 420.0, 201, 300),
        (420.1, 500.0, 301, 500),
    ],
    "o3": [
        (0.0, 120.0, 0, 50),
        (120.1, 235.0, 51, 100),
        (235.1, 400.0, 101, 200),
        (400.1, 800.0, 201, 300),
        (800.1, 1000.0, 301, 500),
    ],
}


def calculate_sub_ispu(pollutant: str, concentration: float | None) -> int:
    """Menghitung nilai sub-indeks ISPU untuk satu parameter polutan."""
    if concentration is None or pd.isna(concentration) or concentration < 0:
        return 0
    breakpoints = ISPU_BREAKPOINTS.get(pollutant)
    if not breakpoints:
        return 0

    floored_conc = math.floor(float(concentration) * 10) / 10

    for x_b, x_a, i_b, i_a in breakpoints:
        if x_b <= floored_conc <= x_a:
            return round(((i_a - i_b) / (x_a - x_b)) * (floored_conc - x_b) + i_b)
    return 500 if floored_conc > breakpoints[-1][1] else 0


def calculate_ispu(pm2_5: float = 0.0, pm10: float = 0.0, o3: float = 0.0) -> dict:
    """Menghitung nilai ISPU keseluruhan (nilai maksimum) dan enum kategorinya."""
    scores = {
        "PM2.5": calculate_sub_ispu("pm2_5", pm2_5),
        "PM10": calculate_sub_ispu("pm10", pm10),
        "O3": calculate_sub_ispu("o3", o3),
    }
    param_kritis = max(scores, key=scores.get)
    nilai_ispu = scores[param_kritis]

    if nilai_ispu <= 50:
        kategori = "baik"
    elif nilai_ispu <= 100:
        kategori = "sedang"
    elif nilai_ispu <= 200:
        kategori = "tidak_sehat"
    elif nilai_ispu <= 300:
        kategori = "sangat_tidak_sehat"
    else:
        kategori = "berbahaya"

    return {
        "ISPU": nilai_ispu,
        "Kategori_ISPU": kategori,
        "Parameter_Kritis": param_kritis,
        "Sub_Indeks": scores,
    }


# ==========================================
# 2. GEOCODING & DETEKSI LOKASI
# ==========================================


def get_coordinates_by_city(city_name: str) -> tuple[float, float]:
    url = "https://geocoding-api.open-meteo.com/v1/search"
    params = {"name": city_name, "count": 1, "language": "id", "format": "json"}
    try:
        response = requests.get(url, params=params, timeout=10).json()
        if "results" in response and len(response["results"]) > 0:
            result = response["results"][0]
            lat = result["latitude"]
            lon = result["longitude"]
            logger.info(
                "Lokasi ditemukan: %s (Lat: %s, Lon: %s)", result["name"], lat, lon
            )
            return lat, lon

        logger.warning(
            "Tidak dapat menemukan lokasi untuk '%s'. Menggunakan default Jakarta.",
            city_name,
        )
        return -6.2088, 106.8456
    except (requests.RequestException, ValueError, KeyError) as e:
        logger.warning(
            "Gagal mendapatkan koordinat untuk '%s': %s. Default ke Jakarta.",
            city_name,
            e,
        )
        return -6.2088, 106.8456


def get_user_location() -> tuple[float, float]:
    """Fungsi deteksi lokasi berdasarkan IP pengguna (untuk CLI/eksperimen lokal)."""
    providers = [
        (
            "https://ipapi.co/json/",
            lambda r: (r.get("latitude"), r.get("longitude"), r.get("city")),
        ),
        (
            "http://ip-api.com/json",
            lambda r: (
                (r.get("lat"), r.get("lon"), r.get("city"))
                if r.get("status") == "success"
                else (None, None, None)
            ),
        ),
        (
            "https://ipwho.is/",
            lambda r: (
                (r.get("latitude"), r.get("longitude"), r.get("city"))
                if r.get("success")
                else (None, None, None)
            ),
        ),
    ]

    for url, extractor in providers:
        try:
            res = requests.get(url, timeout=4).json()
            lat, lon, city = extractor(res)
            if lat is not None and lon is not None:
                logger.info("Lokasi terdeteksi: %s (Lat: %s, Lon: %s)", city, lat, lon)
                return float(lat), float(lon)
        except (requests.RequestException, ValueError) as e:
            logger.debug("Provider %s gagal: %s", url, e)

    logger.warning("Gagal mendeteksi lokasi IP. Menggunakan default Jakarta.")
    return -6.2088, 106.8456


# ==========================================
# 3. FETCH & CLEANING DATA KUALITAS UDARA
# ==========================================


def fetch_and_clean_air_quality(
    latitude: float,
    longitude: float,
    start_date: str | None = None,
    end_date: str | None = None,
    return_full_df: bool = False,
) -> pd.DataFrame | pd.Series | None:
    url = "https://air-quality-api.open-meteo.com/v1/air-quality"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "hourly": ["pm2_5", "pm10", "carbon_dioxide", "ozone", "us_aqi"],
        "timezone": "GMT",
    }

    if start_date is not None:
        params["start_date"] = pd.Timestamp(start_date).strftime("%Y-%m-%d")
    if end_date is not None:
        params["end_date"] = pd.Timestamp(end_date).strftime("%Y-%m-%d")

    try:
        response = requests.get(url, params=params, timeout=15)
        if response.status_code != 200:
            logger.error("Open-Meteo API mengembalikan status %s", response.status_code)
            return None
        raw_json = response.json()["hourly"]
    except (requests.RequestException, ValueError, KeyError) as e:
        logger.error("Gagal mengunduh/parsing data Open-Meteo: %s", e)
        return None

    df = pd.DataFrame(raw_json)
    df["time"] = pd.to_datetime(df["time"], utc=True)
    df = df.drop_duplicates(subset="time").sort_values("time").reset_index(drop=True)

    sensor_columns = ["pm2_5", "pm10", "carbon_dioxide", "ozone", "us_aqi"]
    df[sensor_columns] = df[sensor_columns].interpolate(method="linear")
    df[sensor_columns] = df[sensor_columns].fillna(df[sensor_columns].mean()).fillna(0)

    df[sensor_columns] = df[sensor_columns].round(2)
    df["us_aqi"] = df["us_aqi"].astype(int)

    df["ISPU"] = df.apply(
        lambda row: calculate_ispu(row["pm2_5"], row["pm10"], row["ozone"])["ISPU"],
        axis=1,
    )

    df.rename(
        columns={
            "time": "Waktu",
            "pm2_5": "PM2.5 (µg/m³)",
            "pm10": "PM10 (µg/m³)",
            "carbon_dioxide": "CO2 (ppm)",
            "ozone": "O3 (µg/m³)",
            "us_aqi": "AQI_US",
        },
        inplace=True,
    )

    if return_full_df:
        return df

    now_utc = pd.Timestamp.now(tz="UTC").floor("h")
    available_data = df[df["Waktu"] <= now_utc]
    if available_data.empty:
        return None
    return available_data.iloc[-1]


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    lat_val, lon_val = get_user_location()
    latest = fetch_and_clean_air_quality(lat_val, lon_val)
    print(latest)
