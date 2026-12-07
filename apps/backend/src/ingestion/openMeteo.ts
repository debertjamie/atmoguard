import {
  type AqiReading,
  calculateIspuFromPm25,
  categoryForAqi,
  categoryForIspu,
  type ForecastResponse,
  type Location,
  type PollutantKey,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { cache, cacheKeys } from "../services/cache";

interface OpenMeteoAirQualityPayload {
  current?: {
    time?: string;
    us_aqi?: number | null;
    pm2_5?: number | null;
    pm10?: number | null;
    ozone?: number | null;
    nitrogen_dioxide?: number | null;
    sulphur_dioxide?: number | null;
    carbon_monoxide?: number | null;
  };
  hourly?: {
    time?: string[];
    us_aqi?: Array<number | null>;
    pm2_5?: Array<number | null>;
  };
}

export interface IngestionRunSummary {
  ranAt: string;
  succeeded: number;
  failed: number;
  errors: string[];
}

/** Bacaan lebih tua dari ini ditandai `stale`, sama dengan aturan di db/aqiRepo.ts. */
export const STALE_MS = 3 * 60 * 60 * 1000;
const FORECAST_DAYS = 7;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MODEL_VERSION = "cams";

/** Satu jam dari data per jam Open-Meteo, termasuk jam yang sudah lewat hari ini (untuk AQI maksimum harian). */
export interface ForecastPoint {
  at: string;
  aqi: number;
  pm25: number | null;
}

// Salinan di memori: bacaan terbaru replika ini, dan prakiraan bila Supabase belum dikonfigurasi.
const latestReadings = new Map<number, AqiReading>();
const latestForecasts = new Map<number, ForecastResponse>();
const historyBuffer = new Map<
  number,
  Array<{ at: string; aqi: number; pm25: number | null }>
>();
let lastRunSummary: IngestionRunSummary | null = null;

function pickDominantPollutant(
  pollutants: AqiReading["pollutants"],
): PollutantKey {
  if (pollutants.pm25 !== null) return "pm25";
  if (pollutants.pm10 !== null) return "pm10";
  if (pollutants.o3 !== null) return "o3";
  if (pollutants.no2 !== null) return "no2";
  if (pollutants.so2 !== null) return "so2";
  if (pollutants.co !== null) return "co";
  return "pm25";
}

/** Waktu Open-Meteo (timezone=UTC, tanpa "Z") ke ISO UTC. `null` bila tidak ada atau tidak valid. */
function toIsoUtc(timeStr?: string): string | null {
  if (!timeStr) return null;
  const parsed = new Date(timeStr.endsWith("Z") ? timeStr : `${timeStr}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** "YYYY-MM-DD" menurut WIB, supaya satu hari prakiraan = 00.00 sampai 24.00 WIB. */
function wibDate(iso: string): string {
  return new Date(Date.parse(iso) + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function buildOpenMeteoUrl(lat: number, lon: number): string {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current:
      "us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone",
    hourly: "us_aqi,pm2_5",
    forecast_days: String(FORECAST_DAYS),
    timezone: "UTC",
  });
  return `https://air-quality-api.open-meteo.com/v1/air-quality?${params.toString()}`;
}

/** Simpan ke air_quality_data, kecuali jam yang sama sudah tersimpan (cron bisa jalan dua kali). */
async function saveReading(reading: AqiReading) {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  const { data: existing, error: readError } = await supabase
    .from("air_quality_data")
    .select("data_id")
    .eq("location_id", reading.locationId)
    .eq("timestamp", reading.observedAt)
    .limit(1);
  if (readError) throw new Error(`Gagal membaca air_quality_data: ${readError.message}`);
  if (existing && existing.length > 0) return;

  const { error } = await supabase.from("air_quality_data").insert({
    location_id: reading.locationId,
    aqi_value: reading.aqi,
    pm25: reading.pollutants.pm25,
    pm10: reading.pollutants.pm10,
    o3: reading.pollutants.o3,
    timestamp: reading.observedAt,
  });
  // supabase-js tidak melempar error, jadi harus dicek di sini.
  if (error) throw new Error(`Gagal menyimpan bacaan: ${error.message}`);
}

/** Prakiraan per jam (72 jam ke depan) dan AQI maksimum per hari WIB, dari jam-jam yang urut waktu. */
export function buildForecast(
  locationId: number,
  issuedAt: string,
  points: ForecastPoint[],
): ForecastResponse {
  const hourly: ForecastResponse["hourly"] = [];
  const dailyMax = new Map<string, number>();

  for (const { at, aqi } of points) {
    const day = wibDate(at);
    if (aqi > (dailyMax.get(day) ?? -1)) dailyMax.set(day, aqi);
    // Jam yang sudah lewat tidak masuk prakiraan per jam.
    if (at >= issuedAt && hourly.length < 72) {
      hourly.push({ at, aqi, category: categoryForAqi(aqi) });
    }
  }

  const daily: ForecastResponse["daily"] = [...dailyMax.entries()]
    .filter(([date]) => date >= wibDate(issuedAt))
    .slice(0, FORECAST_DAYS)
    .map(([date, aqiMax]) => ({ date, aqiMax, category: categoryForAqi(aqiMax) }));

  return { locationId, issuedAt, modelVersion: MODEL_VERSION, hourly, daily };
}

/**
 * Simpan prakiraan ke tabel `forecasts` supaya tetap ada saat container tidur atau di replika lain.
 * Hanya prakiraan terbaru per kota yang dipakai, jadi yang lebih lama dihapus agar tabel tidak terus membesar.
 */
async function saveForecast(locationId: number, issuedAt: string, points: ForecastPoint[]) {
  if (!isSupabaseConfigured() || points.length === 0) return;
  const supabase = getSupabaseClient();
  const { data: existing, error: readError } = await supabase
    .from("forecasts")
    .select("forecast_id")
    .eq("location_id", locationId)
    .eq("issued_at", issuedAt)
    .limit(1);
  if (readError) throw new Error(`Gagal membaca forecasts: ${readError.message}`);

  if (!existing || existing.length === 0) {
    const { error } = await supabase.from("forecasts").insert(
      points.map((p) => ({
        location_id: locationId,
        issued_at: issuedAt,
        target_at: p.at,
        aqi_pred: p.aqi,
        pm25_pred: p.pm25,
        category: categoryForAqi(p.aqi),
        model_version: MODEL_VERSION,
      })),
    );
    if (error) throw new Error(`Gagal menyimpan prakiraan: ${error.message}`);
  }

  const { error: deleteError } = await supabase
    .from("forecasts")
    .delete()
    .eq("location_id", locationId)
    .lt("issued_at", issuedAt);
  if (deleteError) throw new Error(`Gagal menghapus prakiraan lama: ${deleteError.message}`);
}

/** Baris tabel `forecasts` ke ForecastResponse. Hanya terbitan terbaru yang dipakai, `null` bila kosong atau basi. */
export function forecastFromRows(
  locationId: number,
  rows: Array<{ issued_at: string; target_at: string; aqi_pred: number; pm25_pred: number | null }>,
  now = Date.now(),
): ForecastResponse | null {
  if (rows.length === 0) return null;
  // Waktu dari Postgres berformat "+00:00", disamakan dulu ke ISO "Z".
  const iso = (t: string) => new Date(t).toISOString();
  const issuedAt = rows.map((r) => iso(r.issued_at)).reduce((a, b) => (a > b ? a : b));
  if (now - Date.parse(issuedAt) > STALE_MS) return null;
  const points = rows
    .filter((r) => iso(r.issued_at) === issuedAt)
    .map((r) => ({ at: iso(r.target_at), aqi: r.aqi_pred, pm25: r.pm25_pred }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  return buildForecast(locationId, issuedAt, points);
}

export async function ingestLocation(
  location: Location,
  fetchFn: typeof fetch = fetch,
): Promise<{ reading: AqiReading; forecast: ForecastResponse }> {
  const url = buildOpenMeteoUrl(location.lat, location.lon);
  const res = await fetchFn(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status} for ${location.name}`);
  }

  const payload = (await res.json()) as OpenMeteoAirQualityPayload;
  const cur = payload.current ?? {};
  const observedAt = toIsoUtc(cur.time);
  // Tanpa AQI atau waktu, jangan simpan apa pun: AQI 0 akan terbaca "Baik" padahal datanya tidak ada.
  if (cur.us_aqi == null || observedAt === null) {
    throw new Error(`Open-Meteo tidak mengirim us_aqi atau waktu untuk ${location.name}`);
  }

  const pm25 = cur.pm2_5 ?? null;
  const aqi = Math.max(0, Math.round(cur.us_aqi));
  const ispu = pm25 !== null ? calculateIspuFromPm25(pm25) : null;

  const pollutants: AqiReading["pollutants"] = {
    pm25,
    pm10: cur.pm10 ?? null,
    o3: cur.ozone ?? null,
    no2: cur.nitrogen_dioxide ?? null,
    so2: cur.sulphur_dioxide ?? null,
    co: cur.carbon_monoxide ?? null,
  };

  const reading: AqiReading = {
    locationId: location.id,
    observedAt,
    aqi,
    category: categoryForAqi(aqi),
    ispu,
    ispuCategory: ispu !== null ? categoryForIspu(ispu) : null,
    dominantPollutant: pickDominantPollutant(pollutants),
    pollutants,
    source: "open-meteo",
    stale: false, // Dihitung ulang saat dibaca, lihat getIngestedReading.
  };

  const times = payload.hourly?.time ?? [];
  const hourlyAqis = payload.hourly?.us_aqi ?? [];
  const hourlyPm25 = payload.hourly?.pm2_5 ?? [];

  const points: ForecastPoint[] = [];
  for (let i = 0; i < times.length; i++) {
    const at = toIsoUtc(times[i]);
    const value = hourlyAqis[i];
    if (at === null || value == null) continue; // Jam tanpa data dilewati, bukan diisi tebakan.
    points.push({ at, aqi: Math.max(0, Math.round(value)), pm25: hourlyPm25[i] ?? null });
  }
  const forecast = buildForecast(location.id, observedAt, points);

  latestReadings.set(location.id, reading);
  latestForecasts.set(location.id, forecast);

  const hist = historyBuffer.get(location.id) ?? [];
  const deduped = hist.filter((p) => p.at !== observedAt);
  deduped.push({ at: observedAt, aqi, pm25 });
  historyBuffer.set(location.id, deduped.slice(-168));

  await Promise.all([cache.del(cacheKeys.aqiLatest(location.id)), cache.del(cacheKeys.aqiForecast(location.id))]);

  await saveReading(reading);
  await saveForecast(location.id, observedAt, points);
  return { reading, forecast };
}

export async function ingestLocations(
  locations: Location[],
  fetchFn: typeof fetch = fetch,
): Promise<IngestionRunSummary> {
  let succeeded = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const loc of locations) {
    try {
      await ingestLocation(loc, fetchFn);
      succeeded += 1;
    } catch (err) {
      failed += 1;
      errors.push((err as Error).message);
    }
  }

  lastRunSummary = {
    ranAt: new Date().toISOString(),
    succeeded,
    failed,
    errors,
  };
  if (failed > 0) console.warn("[ingestion] gagal:", errors.join(" | "));
  return lastRunSummary;
}

export function getIngestedReading(
  locationId: number,
  now = Date.now(),
): AqiReading | null {
  const reading = latestReadings.get(locationId);
  if (!reading) return null;
  return { ...reading, stale: now - Date.parse(reading.observedAt) > STALE_MS };
}

/** Prakiraan di memori, `null` bila belum ada atau sudah lebih tua dari batas `stale`. */
export function getIngestedForecast(
  locationId: number,
  now = Date.now(),
): ForecastResponse | null {
  const forecast = latestForecasts.get(locationId);
  if (!forecast || now - Date.parse(forecast.issuedAt) > STALE_MS) return null;
  return forecast;
}

export function getIngestedHistory(
  locationId: number,
  hours: number,
): Array<{ at: string; aqi: number; pm25: number | null }> | null {
  const hist = historyBuffer.get(locationId);
  if (!hist || hist.length === 0) return null;
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  return hist.filter((p) => p.at >= since);
}

export function getIngestionStatus(): {
  source: "open-meteo";
  cachedLocations: number;
  lastRun: IngestionRunSummary | null;
} {
  return {
    source: "open-meteo",
    cachedLocations: latestReadings.size,
    lastRun: lastRunSummary,
  };
}

export function resetIngestionStoreForTest(): void {
  latestReadings.clear();
  latestForecasts.clear();
  historyBuffer.clear();
  lastRunSummary = null;
}
