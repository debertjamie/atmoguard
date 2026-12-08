import type { Location } from "@atmoguard/shared";

/** Proyeksi AQI 3 jam ke depan dari service ML (apps/ml), `null` bila ML_URL kosong atau service gagal. */
export async function projectAqi(location: Location, fetchFn: typeof fetch = fetch): Promise<number | null> {
  const base = process.env.ML_URL;
  if (!base) return null;
  try {
    const res = await fetchFn(`${base.replace(/\/$/, "")}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ latitude: location.lat, longitude: location.lon, forecast_hours: 3 }),
      // Service ML bisa tidur (minReplicas 0), jadi beri waktu untuk bangun.
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const projected = ((await res.json()) as { projection?: { projected_aqi?: unknown } | null }).projection?.projected_aqi;
    return typeof projected === "number" && Number.isFinite(projected) ? Math.max(0, Math.round(projected)) : null;
  } catch (err) {
    console.warn("[ml] proyeksi kota %d gagal: %s", location.id, (err as Error).message);
    return null;
  }
}
