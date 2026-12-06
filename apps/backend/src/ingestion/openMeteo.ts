import {
  type AqiReading,
  calculateIspuFromPm25,
  categoryForAqi,
  categoryForIspu,
  fixtures,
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

const latestReadings = new Map<number, AqiReading>();
const latestForecasts = new Map<number, ForecastResponse>();
const historyBuffer = new Map<
  number,
  Array<{ at: string; aqi: number; pm25: number | null }>
>();
let lastRunSummary: IngestionRunSummary | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;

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

function toIsoUtc(timeStr?: string): string {
  if (!timeStr) return new Date().toISOString();
  const normalized = timeStr.endsWith("Z") ? timeStr : `${timeStr}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

export function buildOpenMeteoUrl(lat: number, lon: number): string {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current:
      "us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone",
    hourly: "us_aqi,pm2_5",
    forecast_days: "3",
    timezone: "UTC",
  });
  return `https://air-quality-api.open-meteo.com/v1/air-quality?${params.toString()}`;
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
  const pm25 = cur.pm2_5 ?? null;
  const aqi = Math.max(0, Math.round(cur.us_aqi ?? 0));
  const ispu = pm25 !== null ? calculateIspuFromPm25(pm25) : null;
  const observedAt = toIsoUtc(cur.time);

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
    stale: false,
  };

  const times = payload.hourly?.time ?? [];
  const hourlyAqis = payload.hourly?.us_aqi ?? [];
  const hourlyPm25 = payload.hourly?.pm2_5 ?? [];

  const hourly: ForecastResponse["hourly"] = [];
  const dailyMaxMap = new Map<string, number>();

  for (let i = 0; i < times.length && hourly.length < 72; i++) {
    const at = toIsoUtc(times[i]);
    const hAqi = Math.max(0, Math.round(hourlyAqis[i] ?? aqi));
    hourly.push({ at, aqi: hAqi, category: categoryForAqi(hAqi) });

    const dateKey = at.slice(0, 10);
    const prevMax = dailyMaxMap.get(dateKey) ?? 0;
    if (hAqi > prevMax) dailyMaxMap.set(dateKey, hAqi);
  }

  const daily: ForecastResponse["daily"] = Array.from(dailyMaxMap.entries())
    .slice(0, 7)
    .map(([date, aqiMax]) => ({
      date,
      aqiMax,
      category: categoryForAqi(aqiMax),
    }));

  const forecast: ForecastResponse = {
    locationId: location.id,
    issuedAt: observedAt,
    modelVersion: "cams",
    hourly,
    daily,
  };

  latestReadings.set(location.id, reading);
  latestForecasts.set(location.id, forecast);

  const hist = historyBuffer.get(location.id) ?? [];
  const deduped = hist.filter((p) => p.at !== observedAt);
  deduped.push({ at: observedAt, aqi, pm25: hourlyPm25[0] ?? pm25 });
  historyBuffer.set(location.id, deduped.slice(-168));

  cache.del(cacheKeys.aqiLatest(location.id));
  cache.del(cacheKeys.aqiForecast(location.id));

  if (isSupabaseConfigured()) {
    try {
      await getSupabaseClient().from("air_quality_data").insert({
        location_id: location.id,
        aqi_value: reading.aqi,
        pm25: reading.pollutants.pm25,
        pm10: reading.pollutants.pm10,
        o3: reading.pollutants.o3,
        timestamp: reading.observedAt,
      });
    } catch (err) {
      console.warn("[ingestion] Supabase insert skipped:", (err as Error).message);
    }
  }

  return { reading, forecast };
}

export async function ingestLocations(
  locations: Location[] = fixtures.fixtureLocations,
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
  return lastRunSummary;
}

export function startIngestionScheduler(intervalMs = 60 * 60_000): void {
  if (schedulerTimer) return;
  void ingestLocations().catch((err) => {
    console.warn("[ingestion] initial run failed:", (err as Error).message);
  });
  schedulerTimer = setInterval(() => {
    void ingestLocations().catch((err) => {
      console.warn("[ingestion] scheduled run failed:", (err as Error).message);
    });
  }, intervalMs);
  schedulerTimer.unref();
}

export function getIngestedReading(locationId: number): AqiReading | null {
  return latestReadings.get(locationId) ?? null;
}

export function getIngestedForecast(
  locationId: number,
): ForecastResponse | null {
  return latestForecasts.get(locationId) ?? null;
}

export function getIngestedHistory(
  locationId: number,
  hours: number,
): Array<{ at: string; aqi: number; pm25: number | null }> | null {
  const hist = historyBuffer.get(locationId);
  if (!hist || hist.length === 0) return null;
  return hist.slice(-hours);
}

export function getIngestionStatus(): {
  source: string;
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
