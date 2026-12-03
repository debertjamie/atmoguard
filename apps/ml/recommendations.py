import logging

import pandas as pd

logger = logging.getLogger(__name__)


def get_health_recommendation(aqi: int, ispu: int | None = None) -> dict:
    """Memberikan rekomendasi kesehatan berbasis aturan baseline."""
    effective_index = max(aqi, ispu) if ispu is not None else aqi

    if effective_index <= 50:
        level = "baik"
        outdoor = "Aman untuk semua aktivitas luar ruangan."
        mask = "Tidak diperlukan masker."
        advice = "Nikmati udara segar dan tetap jaga hidrasi."
    elif effective_index <= 100:
        level = "sedang"
        outdoor = "Aktivitas luar ruangan dapat dilakukan seperti biasa."
        mask = "Opsional bagi individu yang sangat sensitif."
        advice = "Kelompok sensitif sebaiknya memantau gejala pernapasan jika beraktivitas lama di luar."
    elif effective_index <= 150:
        level = "tidak_sehat_sensitif"
        outdoor = "Kurangi aktivitas fisik berat yang berkepanjangan di luar ruangan."
        mask = "Disarankan memakai masker KF94/KN95 untuk kelompok sensitif."
        advice = "Penderita asma, anak-anak, dan lansia disarankan lebih sering beristirahat di dalam ruangan."
    elif effective_index <= 200:
        level = "tidak_sehat"
        outdoor = (
            "Hindari aktivitas fisik berat di luar ruangan; pindahkan ke dalam ruangan."
        )
        mask = "Wajib gunakan masker N95/KN95 saat berada di luar."
        advice = "Tutup jendela rumah dan gunakan air purifier jika tersedia."
    elif effective_index <= 300:
        level = "sangat_tidak_sehat"
        outdoor = "Hindari semua aktivitas di luar ruangan."
        mask = "Gunakan masker N95/KN95 secara ketat apabila terpaksa keluar."
        advice = "Tetap berada di dalam ruangan dengan sirkulasi udara tersaring."
    else:
        level = "berbahaya"
        outdoor = "Dilarang beraktivitas di luar ruangan (darurat kualitas udara)."
        mask = "Gunakan respirator N95/P100 jika harus keluar dalam keadaan darurat."
        advice = "Segera cari ruangan tertutup dengan filtrasi udara HEPA dan pantau arahan otoritas kesehatan."

    return {
        "source": "baseline_rules",
        "risk_level": level,
        "us_aqi": aqi,
        "ispu": ispu,
        "outdoor_activity": outdoor,
        "mask": mask,
        "health_advice": advice,
    }


def generate_recommendation_from_record(
    data_aqi: pd.Series | dict | None,
) -> dict | None:
    """Membangun rekomendasi dari satu baris record hasil fetch_and_clean_air_quality."""
    if data_aqi is None:
        return None

    val_aqi = int(data_aqi["AQI_US"])
    val_ispu = (
        int(data_aqi["ISPU"])
        if "ISPU" in data_aqi and pd.notna(data_aqi["ISPU"])
        else None
    )
    return get_health_recommendation(aqi=val_aqi, ispu=val_ispu)
