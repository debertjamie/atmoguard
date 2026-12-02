try:
    from air_quality import (
        calculate_ispu,
        fetch_and_clean_air_quality,
        get_coordinates_by_city,
        get_user_location,
    )
except ImportError:
    from apps.ml.air_quality import (
        calculate_ispu,
        fetch_and_clean_air_quality,
        get_coordinates_by_city,
        get_user_location,
    )


def get_health_recommendation(aqi: int, ispu: int | None = None) -> dict:
    """
    Aturan baseline (fallback) rekomendasi aktivitas dan kesehatan
    berdasarkan standar US AQI (serta menyertakan referensi nilai ISPU jika tersedia).
    """
    if aqi <= 50:
        category = "Baik (Good)"
        color = "Hijau"
        rec = {
            "category": category,
            "color": color,
            "outdoor_activity": "Sangat aman untuk berolahraga dan beraktivitas di luar ruangan.",
            "mask": "Tidak perlu menggunakan masker.",
            "health_advice": "Nikmati udara segar dan ventilasi rumah/ruangan bisa dibuka.",
        }
    elif aqi <= 100:
        category = "Sedang (Moderate)"
        color = "Kuning"
        rec = {
            "category": category,
            "color": color,
            "outdoor_activity": "Masih aman untuk beraktivitas di luar ruangan.",
            "mask": "Disarankan bagi kelompok sensitif (asma, lansia, anak-anak).",
            "health_advice": "Kelompok sensitif sebaiknya mengurangi aktivitas luar berdurasi lama.",
        }
    elif aqi <= 150:
        category = "Tidak Sehat bagi Kelompok Sensitif"
        color = "Jingga/Orange"
        rec = {
            "category": category,
            "color": color,
            "outdoor_activity": "Kurangi aktivitas fisik berat atau olahraga di luar ruangan.",
            "mask": "Gunakan masker (N95/KN95) jika harus beraktivitas di luar.",
            "health_advice": "Gunakan air purifier di dalam ruangan jika tersedia dan tutup jendela.",
        }
    elif aqi <= 200:
        category = "Tidak Sehat (Unhealthy)"
        color = "Merah"
        rec = {
            "category": category,
            "color": color,
            "outdoor_activity": "Hindari olahraga atau aktivitas outdoor berat.",
            "mask": "Wajib menggunakan masker saat berada di luar ruangan.",
            "health_advice": "Kelompok sensitif disarankan tetap berada di dalam ruangan.",
        }
    elif aqi <= 300:
        category = "Sangat Tidak Sehat (Very Unhealthy)"
        color = "Ungu"
        rec = {
            "category": category,
            "color": color,
            "outdoor_activity": "Hindari semua aktivitas di luar ruangan.",
            "mask": "Wajib masker berkualitas tinggi jika terpaksa keluar.",
            "health_advice": "Jalankan air purifier dan hindari membuka pintu/jendela.",
        }
    else:
        category = "Berbahaya (Hazardous)"
        color = "Cokelat/Maroon"
        rec = {
            "category": category,
            "color": color,
            "outdoor_activity": "Dilarang beraktivitas di luar ruangan (Bahaya Kesehatan).",
            "mask": "Wajib masker medis/N95 di dalam ruangan jika sirkulasi buruk.",
            "health_advice": "Semua populasi berisiko mengalami dampak kesehatan serius.",
        }

    # Tambahkan metadata standar untuk konsistensi skema JSON API / fallback LLM
    rec["source"] = "baseline_rules"
    rec["us_aqi"] = int(aqi)
    if ispu is not None:
        rec["ispu"] = int(ispu)

    return rec


if __name__ == "__main__":
    print("=" * 50)
    print("   SISTEM REKOMENDASI KESEHATAN BERDASARKAN AQI")
    print("=" * 50)
    print("1. Gunakan lokasi saat ini (IP)")
    print("2. Cari berdasarkan nama daerah/kota")

    pilihan = input("\nMasukkan pilihan (1 atau 2): ").strip()

    if pilihan == "1":
        LAT, LON = get_user_location()
    elif pilihan == "2":
        kota = input("Masukkan nama daerah/kota: ").strip()
        LAT, LON = get_coordinates_by_city(kota)
    else:
        print("Pilihan tidak valid. Menggunakan lokasi default Jakarta.")
        LAT, LON = -6.2088, 106.8456

    data_aqi = fetch_and_clean_air_quality(latitude=LAT, longitude=LON)

    if data_aqi is not None:
        val_aqi = int(data_aqi["AQI_US"])
        val_ispu = int(data_aqi["ISPU"]) if "ISPU" in data_aqi else None
        ispu_info = calculate_ispu(
            data_aqi["PM2.5 (µg/m³)"],
            data_aqi["PM10 (µg/m³)"],
            data_aqi["O3 (µg/m³)"],
        )

        rekomendasi = get_health_recommendation(val_aqi, ispu=val_ispu)

        print("\n" + "=" * 50)
        print("           HASIL KUALITAS UDARA & REKOMENDASI")
        print("=" * 50)
        print(f"Waktu          : {data_aqi['Waktu']}")
        print(f"AQI US         : {val_aqi} ({rekomendasi['category']})")
        print(
            f"ISPU           : {ispu_info['ISPU']} ({ispu_info['Kategori_ISPU']} - Kritis: {ispu_info['Parameter_Kritis']})"
        )
        print(f"PM2.5          : {data_aqi['PM2.5 (µg/m³)']} µg/m³")
        print(f"PM10           : {data_aqi['PM10 (µg/m³)']} µg/m³")
        print("-" * 50)
        print("REKOMENDASI AKTIVITAS:")
        print(f"• Aktivitas Luar   : {rekomendasi['outdoor_activity']}")
        print(f"• Penggunaan Masker: {rekomendasi['mask']}")
        print(f"• Saran Kesehatan  : {rekomendasi['health_advice']}")
        print("=" * 50)
