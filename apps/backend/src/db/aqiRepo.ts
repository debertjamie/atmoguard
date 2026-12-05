import {
  type AqiReading,
  calculateIspuFromPm25,
  categoryForAqi,
  categoryForIspu,
  fixtures,
  type Location,
} from "@atmoguard/shared";
import { getPgPool, isPgConfigured } from "../config/pg";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";

const FALLBACK_LOCATIONS: Location[] = fixtures.fixtureLocations;

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function sanitizePostgrestFilterValue(raw: string): string {
  return raw.replace(/[,().*%_\\]/g, " ").trim();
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

export async function searchLocationsRepo(
  q: string,
  limit: number,
): Promise<Location[]> {
  if (isPgConfigured()) {
    try {
      const pattern = `%${q.trim()}%`;
      const { rows } = await getPgPool().query<{
        location_id: number;
        nama_kota: string;
        provinsi: string;
        latitude: number;
        longitude: number;
      }>(
        `SELECT location_id, nama_kota, provinsi, latitude, longitude
         FROM locations
         WHERE nama_kota ILIKE $1 OR provinsi ILIKE $1
         ORDER BY location_id ASC
         LIMIT $2`,
        [pattern, limit],
      );
      return rows.map((row) => ({
        id: Number(row.location_id),
        name: row.nama_kota,
        slug: slugify(row.nama_kota),
        province: row.provinsi,
        lat: Number(row.latitude),
        lon: Number(row.longitude),
      }));
    } catch (err) {
      console.warn("[pg] fallback:", (err as Error).message);
    }
  } else if (isSupabaseConfigured()) {
    const safeQuery = sanitizePostgrestFilterValue(q);
    if (safeQuery.length > 0) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("locations")
        .select("location_id, nama_kota, provinsi, latitude, longitude")
        .or(`nama_kota.ilike.%${safeQuery}%,provinsi.ilike.%${safeQuery}%`)
        .limit(limit);

      if (!error && data) {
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
  if (isPgConfigured()) {
    try {
      const { rows } = await getPgPool().query<{
        location_id: number;
        nama_kota: string;
        provinsi: string;
        latitude: number;
        longitude: number;
      }>(
        `SELECT location_id, nama_kota, provinsi, latitude, longitude
         FROM locations
         WHERE location_id = $1
         LIMIT 1`,
        [locationId],
      );
      if (!rows[0]) return null;
      const row = rows[0];
      return {
        id: Number(row.location_id),
        name: row.nama_kota,
        slug: slugify(row.nama_kota),
        province: row.provinsi,
        lat: Number(row.latitude),
        lon: Number(row.longitude),
      };
    } catch (err) {
      console.warn("[pg] fallback:", (err as Error).message);
    }
  } else if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("locations")
      .select("location_id, nama_kota, provinsi, latitude, longitude")
      .eq("location_id", locationId)
      .maybeSingle();

    if (!error) {
      if (!data) return null;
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

  if (isPgConfigured()) {
    try {
      const { rows } = await getPgPool().query<{
        location_id: number;
        nama_kota: string;
        provinsi: string;
        latitude: number;
        longitude: number;
      }>(
        `SELECT location_id, nama_kota, provinsi, latitude, longitude
         FROM locations`,
      );
      if (rows.length > 0) {
        candidates = rows.map((row) => ({
          id: Number(row.location_id),
          name: row.nama_kota,
          slug: slugify(row.nama_kota),
          province: row.provinsi,
          lat: Number(row.latitude),
          lon: Number(row.longitude),
        }));
      }
    } catch (err) {
      console.warn("[pg] fallback:", (err as Error).message);
    }
  } else if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("locations")
      .select("location_id, nama_kota, provinsi, latitude, longitude");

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

function mapReadingRow(
  locationId: number,
  row: {
    aqi_value: number;
    pm25: number | null;
    pm10: number | null;
    o3: number | null;
    timestamp: string | Date;
  },
): AqiReading {
  const aqi = Number(row.aqi_value);
  const pm25 = row.pm25 !== null ? Number(row.pm25) : null;
  const ispu = pm25 !== null ? calculateIspuFromPm25(pm25) : null;
  const ts = new Date(row.timestamp);
  const ageMs = Date.now() - ts.getTime();

  return {
    locationId,
    observedAt: ts.toISOString(),
    aqi,
    category: categoryForAqi(aqi),
    ispu,
    ispuCategory: ispu !== null ? categoryForIspu(ispu) : null,
    dominantPollutant: "pm25",
    pollutants: {
      pm25,
      pm10: row.pm10 !== null ? Number(row.pm10) : null,
      o3: row.o3 !== null ? Number(row.o3) : null,
      no2: null,
      so2: null,
      co: null,
    },
    source: "open-meteo",
    stale: ageMs > 3 * 60 * 60 * 1000,
  };
}

export async function getLatestReadingRepo(
  locationId: number,
): Promise<AqiReading> {
  if (isPgConfigured()) {
    try {
      const { rows } = await getPgPool().query<{
        aqi_value: number;
        pm25: number | null;
        pm10: number | null;
        o3: number | null;
        timestamp: Date;
      }>(
        `SELECT aqi_value, pm25, pm10, o3, "timestamp"
         FROM air_quality_data
         WHERE location_id = $1
         ORDER BY "timestamp" DESC
         LIMIT 1`,
        [locationId],
      );
      if (rows[0]) {
        return mapReadingRow(locationId, rows[0]);
      }
      return { ...fixtures.fixtureCurrentAqi.reading, locationId };
    } catch (err) {
      console.warn("[pg] fallback:", (err as Error).message);
    }
  } else if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("air_quality_data")
      .select("location_id, aqi_value, pm25, pm10, o3, timestamp")
      .eq("location_id", locationId)
      .order("timestamp", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data) {
      return mapReadingRow(locationId, data);
    }
  }

  return {
    ...fixtures.fixtureCurrentAqi.reading,
    locationId,
  };
}

export async function getAqiHistoryRepo(
  locationId: number,
  hours: number,
): Promise<Array<{ at: string; aqi: number; pm25: number | null }>> {
  const sinceIso = new Date(Date.now() - hours * 3600 * 1000).toISOString();

  if (isPgConfigured()) {
    try {
      const { rows } = await getPgPool().query<{
        aqi_value: number;
        pm25: number | null;
        timestamp: Date;
      }>(
        `SELECT aqi_value, pm25, "timestamp"
         FROM air_quality_data
         WHERE location_id = $1 AND "timestamp" >= $2
         ORDER BY "timestamp" ASC`,
        [locationId, sinceIso],
      );
      return rows.map((row) => ({
        at: new Date(row.timestamp).toISOString(),
        aqi: Number(row.aqi_value),
        pm25: row.pm25 !== null ? Number(row.pm25) : null,
      }));
    } catch (err) {
      console.warn("[pg] fallback:", (err as Error).message);
    }
  } else if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("air_quality_data")
      .select("aqi_value, pm25, timestamp")
      .eq("location_id", locationId)
      .gte("timestamp", sinceIso)
      .order("timestamp", { ascending: true });

    if (!error && data) {
      return data.map((row) => ({
        at: new Date(row.timestamp).toISOString(),
        aqi: row.aqi_value,
        pm25: row.pm25,
      }));
    }
  }

  return [
    {
      at: fixtures.fixtureCurrentAqi.reading.observedAt,
      aqi: fixtures.fixtureCurrentAqi.reading.aqi,
      pm25: fixtures.fixtureCurrentAqi.reading.pollutants.pm25,
    },
  ].slice(-hours);
}

export async function checkDbReady(): Promise<boolean> {
  if (isPgConfigured()) {
    try {
      await getPgPool().query("SELECT 1");
      return true;
    } catch (err) {
      console.warn("[pg] health check failed:", (err as Error).message);
      return false;
    }
  }
  if (!isSupabaseConfigured()) return true;
  try {
    const { error } = await getSupabaseClient()
      .from("locations")
      .select("location_id")
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}
