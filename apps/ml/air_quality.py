import requests
import pandas as pd
import numpy as np

# ==========================================
# 1. KATEGORI US AQI & KONVERSI ISPU INDONESIA
# ==========================================

def get_aqi_category(aqi_value):
    """Menentukan kategori kualitas udara berdasarkan nilai US AQI."""
    if aqi_value <= 50:
        return "Baik (Good)"
    elif aqi_value <= 100:
        return "Sedang (Moderate)"
    elif aqi_value <= 150:
        return "Tidak Sehat bagi Kelompok Sensitif"
    elif aqi_value <= 200:
        return "Tidak Sehat (Unhealthy)"
    elif aqi_value <= 300:
        return "Sangat Tidak Sehat (Very Unhealthy)"
    else:
        return "Berbahaya (Hazardous)"


# Breakpoints ISPU berdasarkan PermenLHK No. 14 Tahun 2020 (µg/m³)
ISPU_BREAKPOINTS = {
    "pm2_5": [(0.0, 15.5, 0, 50), (15.6, 55.4, 51, 100), (55.5, 150.4, 101, 200), (150.5, 250.4, 201, 300), (250.5, 500.0, 301, 500)],
    "pm10":  [(0.0, 50.0, 0, 50), (50.1, 150.0, 51, 100), (150.1, 350.0, 101, 200), (350.1, 420.0, 201, 300), (420.1, 500.0, 301, 500)],
    "o3":    [(0.0, 120.0, 0, 50), (120.1, 235.0, 51, 100), (235.1, 400.0, 101, 200), (400.1, 800.0, 201, 300), (800.1, 1000.0, 301, 500)],
}


def calculate_sub_ispu(pollutant, concentration):
    """Menghitung nilai sub-indeks ISPU untuk satu parameter polutan."""
    if concentration is None or pd.isna(concentration) or concentration < 0:
        return 0
    breakpoints = ISPU_BREAKPOINTS.get(pollutant)
    if not breakpoints:
        return 0
    for x_b, x_a, i_b, i_a in breakpoints:
        if x_b <= concentration <= x_a:
            return int(round(((i_a - i_b) / (x_a - x_b)) * (concentration - x_b) + i_b))
    return 500 if concentration > breakpoints[-1][1] else 0


def calculate_ispu(pm2_5=0, pm10=0, o3=0):
    """Menghitung nilai ISPU keseluruhan (nilai maksimum) dan kategorinya."""
    scores = {
        "PM2.5": calculate_sub_ispu("pm2_5", pm2_5),
        "PM10": calculate_sub_ispu("pm10", pm10),
        "O3": calculate_sub_ispu("o3", o3),
    }
    param_kritis = max(scores, key=scores.get)
    nilai_ispu = scores[param_kritis]

    if nilai_ispu <= 50:
        kategori = "Baik"
    elif nilai_ispu <= 100:
        kategori = "Sedang"
    elif nilai_ispu <= 200:
        kategori = "Tidak Sehat"
    elif nilai_ispu <= 300:
        kategori = "Sangat Tidak Sehat"
    else:
        kategori = "Berbahaya"

    return {
        "ISPU": nilai_ispu,
        "Kategori_ISPU": kategori,
        "Parameter_Kritis": param_kritis,
        "Sub_Indeks": scores
    }


# ==========================================
# 2. GEOCODING & DETEKSI LOKASI
# ==========================================

def get_coordinates_by_city(city_name):
    try:
        url = f"https://geocoding-api.open-meteo.com/v1/search?name={city_name}&count=1&language=id&format=json"
        response = requests.get(url, timeout=10).json()
        
        if "results" in response and len(response["results"]) > 0:
            result = response["results"][0]
            lat = result["latitude"]
            lon = result["longitude"]
            name = result["name"]
            country = result.get("country", "")
            admin1 = result.get("admin1", "")
            
            print(f"Lokasi ditemukan: {name}, {admin1}, {country} (Latitude: {lat}, Longitude: {lon})")
            return lat, lon
        else:
            print(f"Tidak dapat menemukan lokasi untuk '{city_name}'. Menggunakan default Jakarta.")
            return -6.2088, 106.8456
    except Exception as e:
        print(f"Gagal mendapatkan koordinat untuk '{city_name}'. Menggunakan default Jakarta. Error: {e}")
        return -6.2088, 106.8456


def get_user_location():
    """Fungsi deteksi lokasi berdasarkan IP pengguna."""
    # Provider 1: ipapi.co
    try:
        res = requests.get('https://ipapi.co/json/', timeout=4).json()
        lat, lon, city = res.get('latitude'), res.get('longitude'), res.get('city')
        if lat is not None and lon is not None:
            print(f"Lokasi pengguna terdeteksi: {city} (Latitude: {lat}, Longitude: {lon})")
            return lat, lon
    except Exception:
        pass
    
    # Provider 2: ip-api.com
    try:
        res = requests.get('http://ip-api.com/json', timeout=4).json()
        if res.get('status') == 'success':
            lat, lon, city = res.get('lat'), res.get('lon'), res.get('city')
            print(f"Lokasi pengguna terdeteksi: {city} (Latitude: {lat}, Longitude: {lon})")
            return lat, lon
    except Exception:
        pass

    # Provider 3: ipwho.is
    try:
        res = requests.get('https://ipwho.is/', timeout=4).json()
        if res.get('success'):
            lat, lon, city = res.get('latitude'), res.get('longitude'), res.get('city')
            print(f"Lokasi pengguna terdeteksi: {city} (Latitude: {lat}, Longitude: {lon})")
            return lat, lon
    except Exception:
        pass
            
    # Perbaikan indentasi fallback (di kode lama blok ini sempat berada di dalam try Provider 3)
    print("Gagal mengambil data IP. Menggunakan default Jakarta.")
    return -6.2088, 106.8456


# ==========================================
# 3. FETCH & CLEANING DATA KUALITAS UDARA
# ==========================================

def fetch_and_clean_air_quality(latitude, longitude, start_date=None, end_date=None, return_full_df=False):
    url = "https://air-quality-api.open-meteo.com/v1/air-quality"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "hourly": ["pm2_5", "pm10", "carbon_dioxide", "ozone", "us_aqi"],
        "timezone": "auto"
    }

    if start_date is not None:
        params["start_date"] = pd.Timestamp(start_date).strftime("%Y-%m-%d")
    if end_date is not None:
        params["end_date"] = pd.Timestamp(end_date).strftime("%Y-%m-%d")

    print("Mengunduh data mentah dari Open-Meteo API...")
    response = requests.get(url, params=params, timeout=15)

    if response.status_code != 200:
        print(f"Terjadi kesalahan saat mengunduh data: {response.status_code}")
        return None
    
    raw_json = response.json()['hourly']
    df = pd.DataFrame(raw_json)
    print("Membersihkan data...")
    
    df['time'] = pd.to_datetime(df['time'])
    df = df.drop_duplicates(subset='time').sort_values('time').reset_index(drop=True)
    
    sensor_columns = ['pm2_5', 'pm10', 'carbon_dioxide', 'ozone', 'us_aqi']
    df[sensor_columns] = df[sensor_columns].interpolate(method='linear')
    df[sensor_columns] = df[sensor_columns].fillna(df[sensor_columns].mean()).fillna(0)
    
    df[sensor_columns] = df[sensor_columns].round(2)
    df['us_aqi'] = df['us_aqi'].astype(int)

    # Hitung nilai ISPU untuk setiap baris waktu
    df['ISPU'] = df.apply(
        lambda row: calculate_ispu(row['pm2_5'], row['pm10'], row['ozone'])['ISPU'],
        axis=1
    )
    
    df.rename(columns={
        'time': 'Waktu',
        'pm2_5': 'PM2.5 (µg/m³)',
        'pm10': 'PM10 (µg/m³)',
        'carbon_dioxide': 'CO2 (ppm)',
        'ozone': 'O3 (µg/m³)',
        'us_aqi': 'AQI_US'
    }, inplace=True)
    
    print("Data telah dibersihkan.")

    # Opsi mengembalikan seluruh DataFrame (berguna untuk training model / penyimpanan Parquet)
    if return_full_df:
        return df

    now = pd.Timestamp.now(tz=df['Waktu'].dt.tz).floor('h') if df['Waktu'].dt.tz is not None else pd.Timestamp.now().floor('h')
    available_data = df[df['Waktu'] <= now]
    if available_data.empty:
        return None
    return available_data.iloc[-1]


if __name__ == "__main__":
    print("=" * 45)
    print("Pilih Mode Lokasi Kualitas Udara")
    print("=" * 45)
    print("1. Gunakan lokasi saat ini")
    print("2. Cari berdasarkan nama daerah/kota")
    
    pilihan = input("Masukkan pilihan (1 atau 2): ").strip()
    
    if pilihan == "1":
        LAT, LON = get_user_location()
    elif pilihan == "2":
        kota = input("Masukkan nama daerah/kota: ").strip()
        LAT, LON = get_coordinates_by_city(kota)
    else:
        print("Pilihan tidak valid. Menggunakan lokasi default.")
        LAT, LON = -6.2088, 106.8456

    hasil = fetch_and_clean_air_quality(latitude=LAT, longitude=LON)
    
    if hasil is not None:
        aqi_val = int(hasil['AQI_US'])
        ispu_info = calculate_ispu(hasil['PM2.5 (µg/m³)'], hasil['PM10 (µg/m³)'], hasil['O3 (µg/m³)'])
        
        hasil['Kategori_AQI'] = get_aqi_category(aqi_val)
        hasil['Kategori_ISPU'] = ispu_info['Kategori_ISPU']
        hasil['Parameter_Kritis_ISPU'] = ispu_info['Parameter_Kritis']
        
        print("\n=== Hasil Data Kualitas Udara Real-Time ===")
        print(hasil)