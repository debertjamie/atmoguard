import type { HazeEvent, HazeResponse } from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { haversineKm } from "../db/aqiRepo";

// Aturan sama dengan apps/ml/haze_eta.py, yang diuji pada 109 kejadian asap nyata (eval_haze_eta.py).
const RADIUS_KM = 300;
const CELL_DEG = 0.25;
const MAX_EVENTS = 5;
const ANGLE_TOLERANCE_DEG = 30;
const HOTSPOT_TTL_MS = 10 * 60 * 1000;
const PAGE = 1000;
const MAX_PAGES = 30;
// Kelompok sebesar ini yang di uji 109 kejadian benar-benar menaikkan PM2.5 kota (build_haze_events.py).
const MIN_HOTSPOTS = 5;
const MIN_FRP_MW = 50;
const DIRECTIONS = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];

export interface StoredHotspot {
  lat: number;
  lon: number;
  detectedAt: string;
  /** Daya radiasi api (MW), `null` bila FIRMS tidak mengirimnya */
  frp: number | null;
}

export interface Wind {
  speedKmh: number;
  /** Arah datang angin, derajat dari utara */
  directionDeg: number;
}

/** Titik dari kolom geography: PostgREST mengirim EWKB hex, kadang GeoJSON. */
export function parsePoint(geom: unknown): { lat: number; lon: number } | null {
  if (geom && typeof geom === "object" && "coordinates" in geom) {
    const [lon, lat] = (geom as { coordinates: [number, number] }).coordinates;
    return { lat, lon };
  }
  if (typeof geom !== "string" || !/^[0-9a-fA-F]+$/.test(geom)) return null;
  const buf = Buffer.from(geom, "hex");
  if (buf.length < 21) return null;
  const le = buf[0] === 1;
  const type = le ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
  if ((type & 0xff) !== 1) return null; // bukan POINT
  const off = type & 0x20000000 ? 9 : 5; // lewati SRID bila ada
  if (buf.length < off + 16) return null;
  const lon = le ? buf.readDoubleLE(off) : buf.readDoubleBE(off);
  const lat = le ? buf.readDoubleLE(off + 8) : buf.readDoubleBE(off + 8);
  return { lat, lon };
}

export function bearingDeg(from: { lat: number; lon: number }, to: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLon = (to.lon - from.lon) * rad;
  const x = Math.sin(dLon) * Math.cos(to.lat * rad);
  const y =
    Math.cos(from.lat * rad) * Math.sin(to.lat * rad) - Math.sin(from.lat * rad) * Math.cos(to.lat * rad) * Math.cos(dLon);
  return ((Math.atan2(x, y) / rad) % 360 + 360) % 360;
}

export function compassName(deg: number): string {
  return DIRECTIONS[Math.round(deg / 45) % 8]!;
}

/** Angin membawa asap dari titik api ke kota dalam 24 jam (sudut ≤30° dan jaraknya terjangkau). */
export function windCarriesToward(fire: { lat: number; lon: number }, city: { lat: number; lon: number }, wind: Wind): boolean {
  const distanceKm = haversineKm(fire.lat, fire.lon, city.lat, city.lon);
  if (distanceKm <= 10) return true;
  const plume = (wind.directionDeg + 180) % 360;
  const diff = Math.abs(((plume - bearingDeg(fire, city) + 540) % 360) - 180);
  const reachKm = wind.speedKmh * Math.cos((diff * Math.PI) / 180) * 24;
  return diff <= ANGLE_TOLERANCE_DEG && wind.speedKmh > 0.5 && distanceKm <= reachKm;
}

/** Kelompokkan titik api dalam radius 300 km per sel 0,25°. Kelompok besar dulu, lalu yang terdekat. */
export function buildHazeEvents(
  city: { lat: number; lon: number },
  hotspots: StoredHotspot[],
  wind: Wind | null,
): HazeEvent[] {
  const cells = new Map<string, StoredHotspot[]>();
  for (const h of hotspots) {
    if (haversineKm(city.lat, city.lon, h.lat, h.lon) > RADIUS_KM) continue;
    const key = `${Math.floor(h.lat / CELL_DEG)}:${Math.floor(h.lon / CELL_DEG)}`;
    cells.set(key, [...(cells.get(key) ?? []), h]);
  }

  return [...cells.values()]
    .map((points) => {
      const center = {
        lat: Math.round((points.reduce((s, p) => s + p.lat, 0) / points.length) * 1e4) / 1e4,
        lon: Math.round((points.reduce((s, p) => s + p.lon, 0) / points.length) * 1e4) / 1e4,
      };
      const detectedAt = points.map((p) => p.detectedAt).reduce((a, b) => (a > b ? a : b));
      const frpMw = points.reduce((sum, p) => sum + (p.frp ?? 0), 0);
      return {
        center,
        count: points.length,
        detectedAt,
        large: points.length >= MIN_HOTSPOTS && frpMw >= MIN_FRP_MW,
        distanceKm: haversineKm(city.lat, city.lon, center.lat, center.lon),
      };
    })
    .sort((a, b) => Number(b.large) - Number(a.large) || a.distanceKm - b.distanceKm)
    .slice(0, MAX_EVENTS)
    .map(({ center, count, detectedAt, large, distanceKm }, i) => {
      const windToward = wind ? windCarriesToward(center, city, wind) : null;
      return {
        id: i + 1,
        hotspot: center,
        hotspotCount: count,
        detectedAt,
        distanceKm: Math.round(distanceKm * 10) / 10,
        direction: compassName(bearingDeg(city, center)),
        windToward,
        large,
        summary: !large
          ? "Titik api kecil. Asapnya kemungkinan tidak sampai ke kotamu."
          : windToward === null
            ? "Data angin belum bisa diambil, jadi arah asap belum diketahui."
            : windToward
              ? "Angin bertiup dari titik api ke arah kotamu. Asap mungkin sampai, tetapi waktunya belum bisa diperkirakan."
              : "Saat ini angin tidak bertiup dari titik api ke arah kotamu.",
      };
    });
}

let hotspotCache: { at: number; hotspots: StoredHotspot[] } | null = null;

/** Titik api 24 jam terakhir dari tabel fire_hotspots (diisi /internal/firms). Disimpan 10 menit di memori. */
async function recentHotspots(now = Date.now()): Promise<StoredHotspot[]> {
  if (!isSupabaseConfigured()) return [];
  if (hotspotCache && now - hotspotCache.at < HOTSPOT_TTL_MS) return hotspotCache.hotspots;

  const since = new Date(now - 24 * 3600 * 1000).toISOString();
  const hotspots: StoredHotspot[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await getSupabaseClient()
      .from("fire_hotspots")
      .select("detected_at, geom, confidence, frp")
      .gte("detected_at", since)
      .order("hotspot_id")
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(`Gagal membaca titik api: ${error.message}`);
    for (const row of data ?? []) {
      if (row.confidence === "low") continue; // keyakinan rendah VIIRS sering bukan kebakaran
      const point = parsePoint(row.geom);
      if (point) hotspots.push({ ...point, detectedAt: new Date(row.detected_at).toISOString(), frp: row.frp });
    }
    if (!data || data.length < PAGE) break;
  }
  hotspotCache = { at: now, hotspots };
  return hotspots;
}

/** Angin 120 m saat ini di kota, ketinggian yang membawa asap (sama dengan haze_eta.py). */
async function currentWind(lat: number, lon: number, fetchFn: typeof fetch): Promise<Wind | null> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "wind_speed_120m,wind_direction_120m",
    timezone: "UTC",
  });
  try {
    const res = await fetchFn(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cur = ((await res.json()) as { current?: { wind_speed_120m?: number; wind_direction_120m?: number } }).current;
    if (cur?.wind_speed_120m == null || cur.wind_direction_120m == null) throw new Error("data angin kosong");
    return { speedKmh: cur.wind_speed_120m, directionDeg: cur.wind_direction_120m };
  } catch (err) {
    console.warn("[haze] gagal mengambil angin:", (err as Error).message);
    return null;
  }
}

export async function getHaze(lat: number, lon: number, fetchFn: typeof fetch = fetch): Promise<HazeResponse> {
  const hotspots = await recentHotspots();
  const nearby = hotspots.some((h) => haversineKm(lat, lon, h.lat, h.lon) <= RADIUS_KM);
  const wind = nearby ? await currentWind(lat, lon, fetchFn) : null;
  return { lat, lon, events: buildHazeEvents({ lat, lon }, hotspots, wind) };
}

export function resetHazeCacheForTest(): void {
  hotspotCache = null;
}
