import type { CheckinRecord, CreateCheckin, PersonalThresholdResponse } from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { getAqiHistoryRepo } from "../db/aqiRepo";
import { ensureUserByClerkId } from "../db/userRepo";

/** Batas PM2.5 umum (µg/m³, akhir kategori Sedang US AQI) sebelum ada batas pribadi. */
const DEFAULT_PM25_THRESHOLD = 35.4;

/** Dipakai bila Supabase belum dikonfigurasi (pengembangan lokal dan tes). */
const memory: Array<CheckinRecord & { clerkUserId: string; idempotencyKey: string | null }> = [];

/** Rata-rata PM2.5 kota itu 24 jam terakhir. `null` bila belum ada datanya. */
async function pm25Last24h(locationId: number): Promise<number | null> {
  const values = (await getAqiHistoryRepo(locationId, 24))
    .map((p) => p.pm25)
    .filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

async function userId(clerkUserId: string): Promise<number> {
  const user = await ensureUserByClerkId(clerkUserId);
  if (!user) throw new Error("Gagal membaca pengguna");
  return user.user_id;
}

const COLUMNS = "checkin_id, location_id, checked_at, symptoms, inhaler_used, exposure_pm25_24h";

interface Row {
  checkin_id: number;
  location_id: number;
  checked_at: string;
  symptoms: string[];
  inhaler_used: boolean;
  exposure_pm25_24h: number | null;
}

function toRecord(r: Row): CheckinRecord {
  return {
    id: r.checkin_id,
    locationId: r.location_id,
    checkedAt: new Date(r.checked_at).toISOString(),
    symptoms: r.symptoms as CheckinRecord["symptoms"], // Divalidasi kontrak saat disimpan.
    inhalerUsed: r.inhaler_used,
    exposurePm2524h: r.exposure_pm25_24h,
  };
}

/** Kunci idempotensi yang sama dari pengguna yang sama mengembalikan catatan lama. */
export async function createCheckin(
  clerkUserId: string,
  input: CreateCheckin,
): Promise<{ record: CheckinRecord; created: boolean }> {
  const key = input.idempotencyKey ?? null;

  if (!isSupabaseConfigured()) {
    const existing = key && memory.find((c) => c.clerkUserId === clerkUserId && c.idempotencyKey === key);
    if (existing) {
      const { clerkUserId: _owner, idempotencyKey: _key, ...record } = existing;
      return { record, created: false };
    }
    const record: CheckinRecord = {
      id: memory.length + 1,
      locationId: input.locationId,
      checkedAt: new Date().toISOString(),
      symptoms: input.symptoms,
      inhalerUsed: input.inhalerUsed,
      exposurePm2524h: await pm25Last24h(input.locationId),
    };
    memory.push({ ...record, clerkUserId, idempotencyKey: key });
    return { record, created: true };
  }

  const supabase = getSupabaseClient();
  const user = await userId(clerkUserId);
  if (key) {
    const { data, error } = await supabase
      .from("symptom_checkins")
      .select(COLUMNS)
      .eq("user_id", user)
      .eq("idempotency_key", key)
      .maybeSingle();
    if (error) throw new Error(`Gagal membaca catatan gejala: ${error.message}`);
    if (data) return { record: toRecord(data), created: false };
  }

  const { data, error } = await supabase
    .from("symptom_checkins")
    .insert({
      user_id: user,
      location_id: input.locationId,
      symptoms: input.symptoms,
      inhaler_used: input.inhalerUsed,
      exposure_pm25_24h: await pm25Last24h(input.locationId),
      idempotency_key: key,
    })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error(`Gagal menyimpan catatan gejala: ${error?.message}`);
  return { record: toRecord(data), created: true };
}

/**
 * Jumlah catatan gejala, dan batas PM2.5 pribadi bila sudah dihitung model di tabel personal_thresholds.
 * Tanpa itu dipakai batas umum, tidak ada angka pribadi tebakan.
 */
export async function getPersonalThreshold(clerkUserId: string): Promise<PersonalThresholdResponse> {
  const fallback = (nSamples: number): PersonalThresholdResponse => ({
    pm25Threshold: DEFAULT_PM25_THRESHOLD,
    nSamples,
    isPersonalized: false,
    updatedAt: new Date().toISOString(),
  });

  if (!isSupabaseConfigured()) {
    return fallback(memory.filter((c) => c.clerkUserId === clerkUserId).length);
  }

  const supabase = getSupabaseClient();
  const user = await userId(clerkUserId);
  const [{ count, error: countError }, { data: personal, error: personalError }] = await Promise.all([
    supabase.from("symptom_checkins").select("checkin_id", { count: "exact", head: true }).eq("user_id", user),
    supabase.from("personal_thresholds").select("pm25_threshold, updated_at").eq("user_id", user).maybeSingle(),
  ]);
  if (countError) throw new Error(`Gagal menghitung catatan gejala: ${countError.message}`);
  if (personalError) throw new Error(`Gagal membaca batas pribadi: ${personalError.message}`);

  if (!personal) return fallback(count ?? 0);
  return {
    pm25Threshold: personal.pm25_threshold,
    nSamples: count ?? 0,
    isPersonalized: true,
    updatedAt: new Date(personal.updated_at).toISOString(),
  };
}

/** Jumlah catatan gejala pengguna sejak waktu itu. */
export async function countCheckinsSince(clerkUserId: string, sinceIso: string): Promise<number> {
  if (!isSupabaseConfigured()) {
    return memory.filter((c) => c.clerkUserId === clerkUserId && Date.parse(c.checkedAt) >= Date.parse(sinceIso)).length;
  }
  const { count, error } = await getSupabaseClient()
    .from("symptom_checkins")
    .select("checkin_id", { count: "exact", head: true })
    .eq("user_id", await userId(clerkUserId))
    .gte("checked_at", sinceIso);
  if (error) throw new Error(`Gagal menghitung catatan gejala: ${error.message}`);
  return count ?? 0;
}

/** Semua catatan gejala pengguna, terbaru dulu (untuk ekspor data). */
export async function listCheckins(clerkUserId: string): Promise<CheckinRecord[]> {
  if (!isSupabaseConfigured()) {
    return memory
      .filter((c) => c.clerkUserId === clerkUserId)
      .map(({ clerkUserId: _owner, idempotencyKey: _key, ...record }) => record)
      .reverse();
  }
  const { data, error } = await getSupabaseClient()
    .from("symptom_checkins")
    .select(COLUMNS)
    .eq("user_id", await userId(clerkUserId))
    .order("checked_at", { ascending: false });
  if (error || !data) throw new Error(`Gagal membaca catatan gejala: ${error?.message}`);
  return data.map(toRecord);
}

/** Hanya untuk penyimpanan memori. Di Supabase barisnya ikut terhapus bersama baris users. */
export function forgetCheckinsInMemory(clerkUserId: string): void {
  for (let i = memory.length - 1; i >= 0; i--) if (memory[i]!.clerkUserId === clerkUserId) memory.splice(i, 1);
}

export function resetCheckinStoreForTest(): void {
  memory.length = 0;
}
