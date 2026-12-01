import {
  type AqiHistoryPoint,
  type AqiReading,
  calculateIspuFromPm25,
  categoryForAqi,
  categoryForIspu,
  fixtures,
  type Location,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";

const FALLBACK_LOCATIONS: Location[] = [
  fixtures.fixtureLocationYogyakarta,
  fixtures.fixtureLocationPalangkaraya,
];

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

export async function searchLocationsRepo(
  q: string,
  limit: number,
): Promise<Location[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("locations")
      .select("location_id, nama_kota, provinsi, latitude, longitude")
      .or(`nama_kota.ilike.%${q}%,provinsi.ilike.%${q}%`)
      .limit(limit);

    if (!error && data && data.length > 0) {
      return data.map((row) => ({
        id: row.location_id,
        name: row.nama_kota,
        slug: slugify(row.nama_kota),
        province: row.provinsi,
        latitude: row.latitude,
        longitude: row.longitude,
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
        latitude: data.latitude,
        longitude: data.longitude,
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
        latitude: row.latitude,
        longitude: row.longitude,
      }));
    }
  }

  let nearest = candidates[0];
  let minDistance = haversineKm(lat, lon, nearest.latitude, nearest.longitude);

  for (const loc of candidates.slice(1)) {
    const dist = haversineKm(lat, lon, loc.latitude, loc.longitude);
    if (dist < minDistance) {
      nearest = loc;
      minDistance = dist;
    }
  }

  return { location: nearest, distanceKm: minDistance };
}

export async function getLatestReadingRepo(
  locationId: number,
): Promise<AqiReading> {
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
      const ispu = pm25 !== null ? calculateIspuFromPm25(pm25) : undefined;
      const ageMs = Date.now() - new Date(data.timestamp).getTime();

      return {
        locationId,
        observedAt: new Date(data.timestamp).toISOString(),
        aqi,
        category: categoryForAqi(aqi),
        ...(ispu !== undefined
          ? { ispu, ispuCategory: categoryForIspu(ispu) }
          : {}),
        dominantPollutant: "pm25",
        pollutants: {
          pm25: data.pm25,
          pm10: data.pm10,
          o3: data.o3,
          no2: null,
          so2: null,
          co: null,
        },
        source: "supabase",
        stale: ageMs > 3 * 60 * 60 * 1000,
      };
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
): Promise<AqiHistoryPoint[]> {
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
      return data.map((row) => {
        const ispu =
          row.pm25 !== null ? calculateIspuFromPm25(row.pm25) : undefined;
        return {
          observedAt: new Date(row.timestamp).toISOString(),
          aqi: row.aqi_value,
          category: categoryForAqi(row.aqi_value),
          ...(ispu !== undefined ? { ispu } : {}),
          pm25: row.pm25,
        };
      });
    }
  }

  return fixtures.fixtureAqiHistory.points.slice(-hours);
}
