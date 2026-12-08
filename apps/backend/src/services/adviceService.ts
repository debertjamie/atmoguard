import {
  adviceForCategory,
  PLAN_ACTIVITIES,
  SCHOOL_SLOTS,
  schoolDecision,
  windowStatus,
  type PlanResponse,
  type RecommendationResponse,
  type SchoolStatusResponse,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { findLocationByIdRepo, getAqiHistoryRepo, getForecastRepo, getLatestReadingRepo } from "../db/aqiRepo";

function wibDate(time: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(time);
}

const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+07:00`);

/** AQI per jam hari ini: jam yang sudah lewat dari riwayat, jam berikutnya dari prakiraan. */
async function hourlyAqi(locationId: number): Promise<Array<{ time: number; aqi: number }>> {
  const [history, forecast] = await Promise.all([getAqiHistoryRepo(locationId, 24), getForecastRepo(locationId)]);
  return [
    ...history.map((p) => ({ time: Date.parse(p.at), aqi: p.aqi })),
    ...(forecast?.hourly ?? []).map((p) => ({ time: Date.parse(p.at), aqi: p.aqi })),
  ];
}

/** AQI tertinggi selama rentang waktu (jam yang mencakup awal ikut dihitung), atau AQI saat ini bila tidak ada data. */
function maxAqi(points: Array<{ time: number; aqi: number }>, start: number, end: number, fallback: number): number {
  const inRange = points.filter((p) => p.time > start - 3_600_000 && p.time <= end).map((p) => p.aqi);
  return inRange.length > 0 ? Math.max(...inRange) : fallback;
}

export async function getRecommendation(locationId: number): Promise<RecommendationResponse> {
  const { aqi, category } = await getLatestReadingRepo(locationId);
  return { locationId, aqi, category, ...adviceForCategory(category), source: "rules" };
}

export async function getPlan(locationId: number, now = Date.now()): Promise<PlanResponse> {
  const [points, reading] = await Promise.all([hourlyAqi(locationId), getLatestReadingRepo(locationId)]);
  const date = wibDate(now);
  return {
    locationId,
    date,
    windows: PLAN_ACTIVITIES.map(({ activity, start, end }) => {
      const startAt = at(date, start);
      const endAt = at(date, end);
      return {
        activity,
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
        ...windowStatus(maxAqi(points, startAt, endAt, reading.aqi)),
      };
    }),
  };
}

interface School {
  name: string;
  locationId: number;
}

async function findSchool(id: number): Promise<School | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabaseClient()
    .from("organizations")
    .select("name, location_id")
    .eq("organization_id", id)
    .eq("type", "school")
    .maybeSingle();
  if (error) throw new Error(`Gagal membaca sekolah: ${error.message}`);
  return data ? { name: data.name, locationId: data.location_id } : null;
}

/** Keputusan admin sekolah untuk sesi ini, bila ada, didahulukan dari hitungan otomatis. */
async function savedDecision(schoolId: number, date: string, slot: string) {
  const { data, error } = await getSupabaseClient()
    .from("school_status")
    .select("status, reason, aqi")
    .eq("organization_id", schoolId)
    .eq("for_date", date)
    .eq("slot", slot)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Gagal membaca status sekolah: ${error.message}`);
  return data;
}

/** `null` bila sekolah tidak ada. */
export async function getSchoolStatus(schoolId: number, now = Date.now()): Promise<SchoolStatusResponse | null> {
  const school = await findSchool(schoolId);
  if (!school || !(await findLocationByIdRepo(school.locationId))) return null;

  const date = wibDate(now);
  const slot = now < at(date, SCHOOL_SLOTS.pagi.end) ? "pagi" : "siang";
  const saved = await savedDecision(schoolId, date, slot);
  if (saved) {
    return {
      schoolId,
      schoolName: school.name,
      forDate: date,
      slot,
      status: saved.status as SchoolStatusResponse["status"],
      reason: saved.reason,
      aqi: saved.aqi,
    };
  }

  const [points, reading] = await Promise.all([hourlyAqi(school.locationId), getLatestReadingRepo(school.locationId)]);
  const aqi = maxAqi(points, at(date, SCHOOL_SLOTS[slot].start), at(date, SCHOOL_SLOTS[slot].end), reading.aqi);
  return { schoolId, schoolName: school.name, forDate: date, slot, aqi, ...schoolDecision(aqi) };
}
