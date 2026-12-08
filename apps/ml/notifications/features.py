"""Fitur model prakiraan AQI. Dipakai bersama oleh train_model.py dan projection_trigger.py
supaya fitur saat melatih dan saat memprakirakan selalu sama."""

import numpy as np
import pandas as pd

HORIZON_HOURS = 3
LAG_HOURS = 6

# Kolom mentah per jam dari Open-Meteo (air quality + cuaca), dengan kolom "time" UTC.
RAW_COLUMNS = [
    "pm2_5",
    "pm10",
    "ozone",
    "us_aqi",
    "wind_speed_10m",
    "wind_direction_10m",
    "relative_humidity_2m",
]

FEATURE_COLUMNS = [
    "pm2_5",
    "pm10",
    "ozone",
    "us_aqi",
    *[f"aqi_lag{k}" for k in range(1, LAG_HOURS + 1)],
    "pm25_lag1",
    "pm25_lag3",
    "aqi_diff1",
    "aqi_diff3",
    "hour_sin",
    "hour_cos",
    "wind_speed_10m",
    "wind_u",
    "wind_v",
    "relative_humidity_2m",
]


def build_features(hourly: pd.DataFrame) -> pd.DataFrame:
    """Tambahkan fitur ke data per jam satu lokasi. Baris tanpa riwayat lengkap 6 jam berisi NaN.

    Jam yang bolong tidak dilompati: lag dihitung dari jam yang benar-benar 1 sampai 6 jam sebelumnya.
    """
    df = hourly.copy()
    df["time"] = pd.to_datetime(df["time"], utc=True)
    df = (
        df.drop_duplicates(subset="time")
        .set_index("time")
        .sort_index()
        .asfreq("h")  # jam yang hilang menjadi NaN, bukan digeser
    )
    for k in range(1, LAG_HOURS + 1):
        df[f"aqi_lag{k}"] = df["us_aqi"].shift(k)
    df["pm25_lag1"] = df["pm2_5"].shift(1)
    df["pm25_lag3"] = df["pm2_5"].shift(3)
    df["aqi_diff1"] = df["us_aqi"] - df["aqi_lag1"]
    df["aqi_diff3"] = df["us_aqi"] - df["aqi_lag3"]
    local_hour = (df.index.hour + 7) % 24  # WIB
    df["hour_sin"] = np.sin(2 * np.pi * local_hour / 24)
    df["hour_cos"] = np.cos(2 * np.pi * local_hour / 24)
    rad = np.deg2rad(df["wind_direction_10m"])
    df["wind_u"] = df["wind_speed_10m"] * np.sin(rad)
    df["wind_v"] = df["wind_speed_10m"] * np.cos(rad)
    return df.reset_index()


def add_target(df: pd.DataFrame) -> pd.DataFrame:
    """Target latih: perubahan AQI tepat HORIZON_HOURS jam ke depan (data harus per jam tanpa lompatan)."""
    out = df.copy()
    out["target_delta"] = out["us_aqi"].shift(-HORIZON_HOURS) - out["us_aqi"]
    return out
