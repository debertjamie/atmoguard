import os
import sys

import joblib
import numpy as np
import pandas as pd
import requests
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    from air_quality import get_user_location
except ImportError:
    from apps.ml.air_quality import get_user_location


def train_and_save_mlr_model(
    lat, lon, forecast_hours=3, model_filename="mlr_aqi_model.pkl"
):
    """
    Melatih model Multiple Linear Regression menggunakan data histori 7 hari
    dan menyimpannya ke dalam file .pkl
    """
    print("Mengunduh data histori dari Open-Meteo API...")
    url = "https://air-quality-api.open-meteo.com/v1/air-quality"
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": ["pm2_5", "pm10", "carbon_dioxide", "ozone", "us_aqi"],
        "past_days": 7,
        "timezone": "auto",
    }

    try:
        response = requests.get(url, params=params, timeout=15).json()
        df = pd.DataFrame(response["hourly"])
        df["time"] = pd.to_datetime(df["time"])

        features = ["pm2_5", "pm10", "carbon_dioxide", "ozone", "us_aqi"]
        df["target_aqi"] = df["us_aqi"].shift(-forecast_hours)

        clean_df = df.dropna(subset=["target_aqi"] + features)

        X = clean_df[features]
        y = clean_df["target_aqi"]

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, shuffle=False
        )

        print("Melatih model Multiple Linear Regression...")
        model = LinearRegression()
        model.fit(X_train, y_train)

        y_pred = model.predict(X_test)
        r2 = r2_score(y_test, y_pred)
        mae = mean_absolute_error(y_test, y_pred)
        rmse = np.sqrt(mean_squared_error(y_test, y_pred))

        print("\n=== HASIL EVALUASI MODEL MLR ===")
        print(f"R² Score (Akurasi) : {r2:.4f}")
        print(f"MAE (Error Rata²)  : {mae:.2f} poin AQI")
        print(f"RMSE               : {rmse:.2f} poin AQI")
        print("================================")

        model_path = os.path.join(os.path.dirname(__file__), model_filename)
        joblib.dump(model, model_path)
        print(f"Model berhasil disimpan di: {model_path}\n")

        return {"model": model, "r2": r2, "mae": mae, "rmse": rmse}

    except (requests.RequestException, ValueError, KeyError, OSError) as e:
        print(f"Gagal melatih model MLR: {e}")
        return None


if __name__ == "__main__":
    lat, lon = get_user_location()
    train_and_save_mlr_model(lat, lon, forecast_hours=3)
