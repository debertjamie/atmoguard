import {
  type AqiReading,
  calculateIspuFromPm25,
  categoryForAqi,
  categoryForIspu,
  fixtures,
  type ForecastResponse,
  type Location,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import {
  forecastFromRows,
  getIngestedForecast,
  getIngestedHistory,
  getIngestedReading,
  ingestLocation,
} from "../ingestion/openMeteo";

const REFRESH_COOLDOWN_MS = 10 * 60 * 1000;
const refreshing = new Map<number, Promise<void>>();
const lastRefresh = new Map<number, number>();

/**
 * Ambil data baru dari Open-Meteo saat dibaca bila data tersimpan sudah basi atau belum ada,
 * supaya halaman tidak bergantung pada cron yang bisa telat. Paling sering sekali per 10 menit per kota.
 */
async function refreshLocation(locationId: number, now = Date.now()): Promise<void> {
  const running = refreshing.get(locationId);
  if (running) return running;
  if (now - (lastRefresh.get(locationId) ?? 0) < REFRESH_COOLDOWN_MS) return;
  lastRefresh.set(locationId, now);

  const task = (async () => {
    const location = await findLocationByIdRepo(locationId);
    if (location) await ingestLocation(location);
  })()
    .catch((err: Error) => console.warn("[aqi] gagal memperbarui kota %s: %s", String(locationId).replace(/[\r\n]/g, ""), err.message))
    .finally(() => refreshing.delete(locationId));
  refreshing.set(locationId, task);
  return task;
}

export function resetRefreshForTest(): void {
  refreshing.clear();
  lastRefresh.clear();
}

const FALLBACK_LOCATIONS: Location[] = fixtures.fixtureLocations;

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function sanitizePostgrestFilterValue(raw: string): string {
  return raw.replace(/[,().*%_\\]/g, " ").trim();
}

export async function searchLocationsRepo(
  q: string,
  limit: number,
): Promise<Location[]> {
  const safeQuery = sanitizePostgrestFilterValue(q);
  if (isSupabaseConfigured() && safeQuery.length > 0) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("locations")
      .select("location_id, nama_kota, provinsi, latitude, longitude")
      .or(`nama_kota.ilike.%${safeQuery}%,provinsi.ilike.%${safeQuery}%`)
      .limit(limit);

    if (!error && data && data.length > 0) {
      return data.map((row) => ({
        id: row.location_id,
        name: row.nama_kota,
        slug: slugify(row.nama_kota),
        province: row.provinsi,
        lat: row.latitude,
        lon: row.longitude,
      }));
    }
  }

  const needle = q.toLowerCase();
  return FALLBACK_LOCATIONS.filter(
    (loc) =>
      loc.name.toLowerCase().includes(needle) ||
      loc.province.toLowerCase().includes(needle),
  ).slice(0, limit);
}

export async function findLocationByIdRepo(
  locationId: number,
): Promise<Location | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("locations")
      .select("location_id, nama_kota, provinsi, latitude, longitude")
      .eq("location_id", locationId)
      .maybeSingle();

    if (!error && data) {
      return {
        id: data.location_id,
        name: data.nama_kota,
        slug: slugify(data.nama_kota),
        province: data.provinsi,
        lat: data.latitude,
        lon: data.longitude,
      };
    }
  }

  return FALLBACK_LOCATIONS.find((loc) => loc.id === locationId) ?? null;
}

export async function findNearestLocationRepo(
  lat: number,
  lon: number,
): Promise<{ location: Location; distanceKm: number }> {
  let candidates = FALLBACK_LOCATIONS;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("locations")
      .select("location_id, nama_kota, provinsi, latitude, longitude")
      .limit(100);

    if (!error && data && data.length > 0) {
      candidates = data.map((row) => ({
        id: row.location_id,
        name: row.nama_kota,
        slug: slugify(row.nama_kota),
        province: row.provinsi,
        lat: row.latitude,
        lon: row.longitude,
      }));
    }
  }

  let nearest = candidates[0]!;
  let minDistance = haversineKm(lat, lon, nearest.lat, nearest.lon);

  for (const loc of candidates.slice(1)) {
    const dist = haversineKm(lat, lon, loc.lat, loc.lon);
    if (dist < minDistance) {
      nearest = loc;
      minDistance = dist;
    }
  }

  return { location: nearest, distanceKm: minDistance };
}

/** Semua kota di tabel `locations`. Tanpa Supabase: kota contoh (fixtures). */
export async function listLocationsRepo(): Promise<Location[]> {
  if (!isSupabaseConfigured()) return FALLBACK_LOCATIONS;
  const { data, error } = await getSupabaseClient()
    .from("locations")
    .select("location_id, nama_kota, provinsi, latitude, longitude")
    .order("location_id");
  // Jangan jatuh ke fixtures di sini: ID-nya berbeda dengan tabel, data kota bisa tertukar.
  if (error || !data) throw new Error(`Gagal membaca daftar kota: ${error?.message}`);
  return data.map((row) => ({
    id: row.location_id,
    name: row.nama_kota,
    slug: slugify(row.nama_kota),
    province: row.provinsi,
    lat: row.latitude,
    lon: row.longitude,
  }));
}

export async function getLatestReadingRepo(
  locationId: number,
): Promise<AqiReading> {
  let latest = await readLatest(locationId);
  if (isSupabaseConfigured() && (!latest || latest.stale)) {
    await refreshLocation(locationId);
    latest = (await readLatest(locationId)) ?? latest;
  }
  if (latest) return latest;
  // Data contoh hanya untuk pengembangan tanpa database. Dengan database, lebih baik gagal daripada menampilkan angka palsu.
  if (isSupabaseConfigured()) throw new Error(`Data udara kota ${locationId} belum tersedia`);
  return {
    ...fixtures.fixtureCurrentAqi.reading,
    locationId,
  };
}

async function readLatest(locationId: number): Promise<AqiReading | null> {
  // Salinan di memori bisa lebih lengkap (NO2, SO2, CO) atau lebih lama dari tabel bila ada beberapa replika.
  const ingested = getIngestedReading(locationId);
  const stored = await getStoredReading(locationId);
  if (ingested && (!stored || ingested.observedAt >= stored.observedAt)) return ingested;
  return stored;
}

/** Prakiraan terbaru dari tabel `forecasts`, atau dari memori bila tabelnya kosong, gagal dibaca, atau Supabase belum dikonfigurasi. */
export async function getForecastRepo(locationId: number): Promise<ForecastResponse | null> {
  const forecast = await readForecast(locationId);
  if (forecast || !isSupabaseConfigured()) return forecast;
  await refreshLocation(locationId);
  return readForecast(locationId);
}

async function readForecast(locationId: number): Promise<ForecastResponse | null> {
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabaseClient()
      .from("forecasts")
      .select("issued_at, target_at, aqi_pred, pm25_pred")
      .eq("location_id", locationId);
    if (error) console.error("Gagal membaca prakiraan", error.message);
    const stored = data ? forecastFromRows(locationId, data) : null;
    if (stored) return stored;
  }
  return getIngestedForecast(locationId);
}

async function getStoredReading(locationId: number): Promise<AqiReading | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("air_quality_data")
      .select("location_id, aqi_value, pm25, pm10, o3, timestamp")
      .eq("location_id", locationId)
      .order("timestamp", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data) {
      const aqi = data.aqi_value;
      const pm25 = data.pm25;
      const ispu = pm25 !== null ? calculateIspuFromPm25(pm25) : null;
      const ageMs = Date.now() - new Date(data.timestamp).getTime();

      return {
        locationId,
        observedAt: new Date(data.timestamp).toISOString(),
        aqi,
        category: categoryForAqi(aqi),
        ispu,
        ispuCategory: ispu !== null ? categoryForIspu(ispu) : null,
        dominantPollutant: "pm25",
        pollutants: {
          pm25: data.pm25,
          pm10: data.pm10,
          o3: data.o3,
          no2: null,
          so2: null,
          co: null,
        },
        source: "open-meteo",
        stale: ageMs > 3 * 60 * 60 * 1000,
      };
    }
  }
  return null;
}

export async function getAqiHistoryRepo(
  locationId: number,
  hours: number,
): Promise<Array<{ at: string; aqi: number; pm25: number | null }>> {
  if (isSupabaseConfigured()) {
    const sinceIso = new Date(Date.now() - hours * 3600 * 1000).toISOString();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("air_quality_data")
      .select("aqi_value, pm25, timestamp")
      .eq("location_id", locationId)
      .gte("timestamp", sinceIso)
      .order("timestamp", { ascending: true });

    if (!error && data && data.length > 0) {
      return data.map((row) => ({
        at: new Date(row.timestamp).toISOString(),
        aqi: row.aqi_value,
        pm25: row.pm25,
      }));
    }
  }

  // Tabel lebih lengkap. Memori hanya berisi jam sejak API terakhir menyala.
  const ingested = getIngestedHistory(locationId, hours);
  if (ingested && ingested.length > 0) return ingested;
  if (isSupabaseConfigured()) return [];

  return [
    {
      at: fixtures.fixtureCurrentAqi.reading.observedAt,
      aqi: fixtures.fixtureCurrentAqi.reading.aqi,
      pm25: fixtures.fixtureCurrentAqi.reading.pollutants.pm25,
    },
  ].slice(-hours);
}
