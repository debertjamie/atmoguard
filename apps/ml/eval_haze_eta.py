import json
import math
import statistics

import requests

from haze_eta import backtest_haze_eta, estimate_haze_eta


def fetch_historical_events(cases: list[dict]) -> list[dict]:
    events = []
    for case in cases:
        resp = requests.get(
            "https://archive-api.open-meteo.com/v1/archive",
            params={
                "latitude": case["source_lat"],
                "longitude": case["source_lon"],
                "start_date": case["date"],
                "end_date": case["date"],
                "hourly": "wind_speed_120m,wind_direction_120m",
                "timezone": "GMT",
            },
            timeout=15,
        )
        resp.raise_for_status()
        hourly = resp.json()["hourly"]
        idx = case["hour"]

        events.append(
            {
                "label": case.get("label", f"{case['date']} {idx:02d}:00"),
                "target_lat": case["target_lat"],
                "target_lon": case["target_lon"],
                "source_lat": case["source_lat"],
                "source_lon": case["source_lon"],
                "wind_speed_kmh": hourly["wind_speed_120m"][idx],
                "wind_direction_deg": hourly["wind_direction_120m"][idx],
                "actual_eta_hours": case["actual_eta_hours"],
            }
        )
    return events


def evaluate_events(events: list[dict]) -> dict:
    errors = []
    abs_errors = []
    sq_errors = []
    approaching_count = 0
    details = []

    for ev in events:
        pred = estimate_haze_eta(
            target_lat=ev["target_lat"],
            target_lon=ev["target_lon"],
            source_lat=ev["source_lat"],
            source_lon=ev["source_lon"],
            wind_speed_kmh=ev["wind_speed_kmh"],
            wind_direction_deg=ev["wind_direction_deg"],
        )
        status = pred.get("status")
        pred_eta = pred.get("eta_hours")
        actual_eta = ev.get("actual_eta_hours")

        row = {
            "event": ev["label"],
            "status": status,
            "pred_eta_hours": pred_eta,
            "actual_eta_hours": actual_eta,
            "confidence": pred.get("confidence"),
        }

        if status == "APPROACHING" and pred_eta is not None and actual_eta is not None:
            approaching_count += 1
            err = pred_eta - actual_eta
            abs_err = abs(err)
            errors.append(err)
            abs_errors.append(abs_err)
            sq_errors.append(err**2)
            row["abs_error_hours"] = round(abs_err, 2)
        else:
            row["abs_error_hours"] = None

        details.append(row)

    total = len(events)
    return {
        "total_events": total,
        "approaching_count": approaching_count,
        "detection_rate": round(approaching_count / total, 3) if total else 0.0,
        "mae_hours": round(statistics.mean(abs_errors), 2) if abs_errors else None,
        "rmse_hours": round(math.sqrt(statistics.mean(sq_errors)), 2)
        if sq_errors
        else None,
        "mean_bias_hours": round(statistics.mean(errors), 2) if errors else None,
        "details": details,
    }


if __name__ == "__main__":
    sample_cases = [
        {
            "label": "Riau 2019-09-14",
            "date": "2019-09-14",
            "hour": 6,
            "source_lat": 0.15,
            "source_lon": 102.10,
            "target_lat": 0.5071,
            "target_lon": 101.4478,
            "actual_eta_hours": 8.0,
            "actual_eta_source": "Estimated reference arrival time for Riau haze evaluation case (2019-09-14)",
        },
        {
            "label": "Sumsel 2019-09-21",
            "date": "2019-09-21",
            "hour": 5,
            "source_lat": -3.45,
            "source_lon": 105.35,
            "target_lat": -2.9761,
            "target_lon": 104.7754,
            "actual_eta_hours": 7.5,
            "actual_eta_source": "Estimated reference arrival time for Sumsel haze evaluation case (2019-09-21)",
        },
        {
            "label": "Kalteng 2019-09-15",
            "date": "2019-09-15",
            "hour": 4,
            "source_lat": -2.75,
            "source_lon": 114.25,
            "target_lat": -2.2136,
            "target_lon": 113.9108,
            "actual_eta_hours": 6.0,
            "actual_eta_source": "Estimated reference arrival time for Kalteng haze evaluation case (2019-09-15)",
        },
        {
            "label": "Kalbar 2019-08-18",
            "date": "2019-08-18",
            "hour": 7,
            "source_lat": -1.85,
            "source_lon": 110.15,
            "target_lat": -0.0263,
            "target_lon": 109.3425,
            "actual_eta_hours": 16.5,
            "actual_eta_source": "Estimated reference arrival time for Kalbar haze evaluation case (2019-08-18)",
        },
        {
            "label": "Jambi 2023-10-02",
            "date": "2023-10-02",
            "hour": 6,
            "source_lat": -2.60,
            "source_lon": 104.30,
            "target_lat": -1.6101,
            "target_lon": 103.6131,
            "actual_eta_hours": 11.0,
            "actual_eta_source": "Estimated reference arrival time for Jambi haze evaluation case (2023-10-02)",
        },
    ]

    events = fetch_historical_events(sample_cases)
    metrics = evaluate_events(events)

    # actual_eta_hours di atas adalah perkiraan, bukan hasil pengamatan, jadi MAE belum mengukur akurasi.
    print(
        "CATATAN: waktu tiba acuan masih perkiraan, bukan hasil pengamatan. "
        "Angka MAE/RMSE di bawah hanya ilustrasi, bukan ukuran akurasi model."
    )
    print("=== Evaluation Metrics ===")
    print(json.dumps(metrics, indent=2))

    print("\n=== backtest_haze_eta Output ===")
    print(json.dumps(backtest_haze_eta(events), indent=2))
