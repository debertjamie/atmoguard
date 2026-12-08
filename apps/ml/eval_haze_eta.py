"""Menguji haze ETA pada kejadian kabut asap nyata di data/haze_events.csv (dibuat oleh build_haze_events.py).

Yang diukur:
- Arah: apakah asap lebih sering benar-benar datang saat model bilang "mendekat" daripada saat
  model bilang "tidak mendekat". Inilah yang ditampilkan ke pengguna.
- Jam tiba: selisih perkiraan dan waktu tiba yang terukur, dibanding menebak satu angka tetap
  (median waktu tiba). Hanya untuk evaluasi, tidak ditampilkan ke pengguna.

Batasan: waktu tiba diukur dari PM2.5 model CAMS, bukan stasiun. Kenaikannya sering bertepatan dengan
pola harian emisi kebakaran (siang hari), jadi angka jam tiba di sini kasar.

Jalankan dari apps/ml: python eval_haze_eta.py
"""

import json
import os

import pandas as pd

from haze_eta import estimate_haze_eta

EVENTS = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "data", "haze_events.csv"
)


def evaluate(events: pd.DataFrame) -> dict:
    preds = [
        estimate_haze_eta(
            target_lat=e.target_lat,
            target_lon=e.target_lon,
            source_lat=e.source_lat,
            source_lon=e.source_lon,
            wind_speed_kmh=e.wind_speed_kmh,
            wind_direction_deg=e.wind_direction_deg,
        )
        for e in events.itertuples()
    ]
    approaching = pd.Series(
        [p["status"] == "APPROACHING" for p in preds], index=events.index
    )
    predicted_eta = pd.Series(
        [p["eta_hours"] for p in preds], index=events.index, dtype=float
    )
    arrived = events["observed_eta_hours"].notna()

    both = approaching & arrived
    error = predicted_eta[both] - events.loc[both, "observed_eta_hours"]
    constant = events.loc[arrived, "observed_eta_hours"].median()

    def rate(mask: pd.Series) -> float | None:
        return round(float(arrived[mask].mean()), 3) if mask.any() else None

    return {
        "events": len(events),
        "per_city": events["city"].value_counts().to_dict(),
        "direction": {
            "arrival_rate_all": rate(pd.Series(True, index=events.index)),
            "arrival_rate_when_approaching": rate(approaching),
            "arrival_rate_when_not_approaching": rate(~approaching),
            "approaching_count": int(approaching.sum()),
            "recall": round(float(both.sum() / arrived.sum()), 3)
            if arrived.any()
            else None,
            "precision": round(float(both.sum() / approaching.sum()), 3)
            if approaching.any()
            else None,
        },
        "eta_hours_not_shown_to_users": {
            "pairs": int(both.sum()),
            "mae": round(float(error.abs().mean()), 2) if both.any() else None,
            "bias": round(float(error.mean()), 2) if both.any() else None,
            "constant_median_mae": round(
                float((events.loc[both, "observed_eta_hours"] - constant).abs().mean()),
                2,
            )
            if both.any()
            else None,
        },
    }


if __name__ == "__main__":
    print(json.dumps(evaluate(pd.read_csv(EVENTS)), indent=2))
