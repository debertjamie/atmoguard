import type {
  CitizenReport,
  CleanAirPlace,
  CreateReportBody,
  NearbyReport,
  Shelter,
  ShelterBody,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { haversineKm } from "../db/aqiRepo";

/** Laporan dan tempat dalam radius ini dianggap dekat, sama dengan mock di frontend. */
const NEAR_KM = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

// --- Laporan asap warga (FR13) ---

interface StoredReport extends CitizenReport {
  clerkUserId: string;
  idempotencyKey: string;
}

/** Dipakai bila Supabase belum dikonfigurasi (pengembangan lokal dan tes). */
const memoryReports: StoredReport[] = [];
const memoryShelters: Shelter[] = [];

const REPORT_COLUMNS =
  "report_id, lat, lon, haze, visibility, burning_smell, note, status, reported_at";

interface ReportRow {
  report_id: number;
  lat: number;
  lon: number;
  haze: string;
  visibility: string;
  burning_smell: boolean;
  note: string | null;
  status: string;
  reported_at: string;
}

// Nilai teks dijaga CHECK di migrasi 004, jadi aman diubah ke tipe kontrak.
function toReport(r: ReportRow): CitizenReport {
  return {
    id: r.report_id,
    lat: r.lat,
    lon: r.lon,
    haze: r.haze as CitizenReport["haze"],
    visibility: r.visibility as CitizenReport["visibility"],
    burningSmell: r.burning_smell,
    note: r.note,
    status: r.status as CitizenReport["status"],
    reportedAt: new Date(r.reported_at).toISOString(),
  };
}

/** Laporan di memori tanpa data pemilik, supaya bentuk jawabannya sama dengan dari tabel. */
function publicReport({ clerkUserId: _owner, idempotencyKey: _key, ...report }: StoredReport): CitizenReport {
  return report;
}

/** Membuat laporan. Kunci idempotensi yang sama dari pengguna yang sama mengembalikan laporan lama. */
export async function createReport(clerkUserId: string, body: CreateReportBody): Promise<CitizenReport> {
  if (!isSupabaseConfigured()) {
    const existing = memoryReports.find(
      (r) => r.clerkUserId === clerkUserId && r.idempotencyKey === body.idempotencyKey,
    );
    if (existing) return publicReport(existing);
    const report: StoredReport = {
      id: memoryReports.length + 1,
      lat: body.lat,
      lon: body.lon,
      haze: body.haze,
      visibility: body.visibility,
      burningSmell: body.burningSmell,
      note: body.note,
      status: "pending",
      reportedAt: new Date().toISOString(),
      clerkUserId,
      idempotencyKey: body.idempotencyKey,
    };
    memoryReports.push(report);
    return publicReport(report);
  }

  const supabase = getSupabaseClient();
  const { data: existing, error: readError } = await supabase
    .from("citizen_reports")
    .select(REPORT_COLUMNS)
    .eq("clerk_user_id", clerkUserId)
    .eq("idempotency_key", body.idempotencyKey)
    .maybeSingle();
  if (readError) throw new Error(`Gagal membaca laporan: ${readError.message}`);
  if (existing) return toReport(existing);

  const { data, error } = await supabase
    .from("citizen_reports")
    .insert({
      clerk_user_id: clerkUserId,
      lat: body.lat,
      lon: body.lon,
      haze: body.haze,
      visibility: body.visibility,
      burning_smell: body.burningSmell,
      note: body.note,
      idempotency_key: body.idempotencyKey,
    })
    .select(REPORT_COLUMNS)
    .single();
  if (error || !data) throw new Error(`Gagal menyimpan laporan: ${error?.message}`);
  return toReport(data);
}

/** Laporan terverifikasi 24 jam terakhir dalam radius 50 km, tanpa titik persis dan tanpa catatan. */
export async function listNearbyReports(lat: number, lon: number, now = Date.now()): Promise<NearbyReport[]> {
  const since = new Date(now - DAY_MS).toISOString();
  let verified: CitizenReport[];
  if (!isSupabaseConfigured()) {
    verified = memoryReports.filter((r) => r.status === "verified" && r.reportedAt > since);
  } else {
    // shortcut: semua laporan 24 jam terakhir dibaca lalu disaring di sini, pindah ke PostGIS bila sudah ribuan per hari.
    const { data, error } = await getSupabaseClient()
      .from("citizen_reports")
      .select(REPORT_COLUMNS)
      .eq("status", "verified")
      .gt("reported_at", since);
    if (error || !data) throw new Error(`Gagal membaca laporan: ${error?.message}`);
    verified = data.map(toReport);
  }
  return verified
    .map((r) => ({
      id: r.id,
      reportedAt: r.reportedAt,
      haze: r.haze,
      visibility: r.visibility,
      burningSmell: r.burningSmell,
      distanceKm: haversineKm(lat, lon, r.lat, r.lon),
    }))
    .filter((r) => r.distanceKm < NEAR_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function adminListReports(status: CitizenReport["status"]): Promise<CitizenReport[]> {
  if (!isSupabaseConfigured()) {
    return memoryReports
      .filter((r) => r.status === status)
      .sort((a, b) => (a.reportedAt < b.reportedAt ? 1 : -1))
      .map(publicReport);
  }
  const { data, error } = await getSupabaseClient()
    .from("citizen_reports")
    .select(REPORT_COLUMNS)
    .eq("status", status)
    .order("reported_at", { ascending: false })
    .limit(100);
  if (error || !data) throw new Error(`Gagal membaca laporan: ${error?.message}`);
  return data.map(toReport);
}

/** `null` bila laporannya tidak ada. */
export async function reviewReport(
  id: number,
  status: "verified" | "rejected",
  reviewerClerkId: string,
): Promise<CitizenReport | null> {
  if (!isSupabaseConfigured()) {
    const report = memoryReports.find((r) => r.id === id);
    if (!report) return null;
    report.status = status;
    return publicReport(report);
  }
  const { data, error } = await getSupabaseClient()
    .from("citizen_reports")
    .update({ status, reviewed_by: reviewerClerkId, reviewed_at: new Date().toISOString() })
    .eq("report_id", id)
    .select(REPORT_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`Gagal menyimpan pemeriksaan laporan: ${error.message}`);
  return data ? toReport(data) : null;
}

// --- Tempat udara bersih (FR15) ---

const SHELTER_COLUMNS = "place_id, name, type, lat, lon, hours, active_during_haze";

interface ShelterRow {
  place_id: number;
  name: string;
  type: string;
  lat: number;
  lon: number;
  hours: string | null;
  active_during_haze: boolean;
}

function toShelter(r: ShelterRow): Shelter {
  return {
    id: r.place_id,
    name: r.name,
    type: r.type as Shelter["type"], // Dijaga CHECK di migrasi 003.
    lat: r.lat,
    lon: r.lon,
    hours: r.hours,
    activeDuringHaze: r.active_during_haze,
  };
}

function toShelterRow(body: Partial<ShelterBody>) {
  return {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.type !== undefined ? { type: body.type } : {}),
    ...(body.lat !== undefined ? { lat: body.lat } : {}),
    ...(body.lon !== undefined ? { lon: body.lon } : {}),
    ...(body.hours !== undefined ? { hours: body.hours } : {}),
    ...(body.activeDuringHaze !== undefined ? { active_during_haze: body.activeDuringHaze } : {}),
  };
}

export async function adminListShelters(): Promise<Shelter[]> {
  if (!isSupabaseConfigured()) return [...memoryShelters];
  const { data, error } = await getSupabaseClient()
    .from("clean_air_places")
    .select(SHELTER_COLUMNS)
    .order("name");
  if (error || !data) throw new Error(`Gagal membaca tempat udara bersih: ${error?.message}`);
  return data.map(toShelter);
}

/** Tempat dalam radius 50 km, terdekat di atas. */
export async function listNearbyShelters(lat: number, lon: number): Promise<CleanAirPlace[]> {
  // shortcut: semua tempat dibaca lalu disaring di sini, pindah ke PostGIS bila sudah ribuan.
  const all = await adminListShelters();
  return all
    .map((s) => ({ ...s, distanceKm: haversineKm(lat, lon, s.lat, s.lon) }))
    .filter((s) => s.distanceKm < NEAR_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function createShelter(body: ShelterBody): Promise<Shelter> {
  if (!isSupabaseConfigured()) {
    const shelter: Shelter = { ...body, id: Math.max(0, ...memoryShelters.map((s) => s.id)) + 1 };
    memoryShelters.push(shelter);
    return shelter;
  }
  const { data, error } = await getSupabaseClient()
    .from("clean_air_places")
    .insert({
      name: body.name,
      type: body.type,
      lat: body.lat,
      lon: body.lon,
      hours: body.hours,
      active_during_haze: body.activeDuringHaze,
    })
    .select(SHELTER_COLUMNS)
    .single();
  if (error || !data) throw new Error(`Gagal menambah tempat: ${error?.message}`);
  return toShelter(data);
}

/** `null` bila tempatnya tidak ada. */
export async function updateShelter(id: number, patch: Partial<ShelterBody>): Promise<Shelter | null> {
  if (!isSupabaseConfigured()) {
    const shelter = memoryShelters.find((s) => s.id === id);
    if (!shelter) return null;
    Object.assign(shelter, patch);
    return { ...shelter };
  }
  const { data, error } = await getSupabaseClient()
    .from("clean_air_places")
    .update(toShelterRow(patch))
    .eq("place_id", id)
    .select(SHELTER_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`Gagal mengubah tempat: ${error.message}`);
  return data ? toShelter(data) : null;
}

/** `false` bila tempatnya tidak ada. */
export async function deleteShelter(id: number): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    const index = memoryShelters.findIndex((s) => s.id === id);
    if (index === -1) return false;
    memoryShelters.splice(index, 1);
    return true;
  }
  const { data, error } = await getSupabaseClient()
    .from("clean_air_places")
    .delete()
    .eq("place_id", id)
    .select("place_id");
  if (error) throw new Error(`Gagal menghapus tempat: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Semua laporan milik pengguna, terbaru dulu (untuk ekspor data). */
export async function listMyReports(clerkUserId: string): Promise<CitizenReport[]> {
  if (!isSupabaseConfigured()) {
    return memoryReports.filter((r) => r.clerkUserId === clerkUserId).map(publicReport).reverse();
  }
  const { data, error } = await getSupabaseClient()
    .from("citizen_reports")
    .select(REPORT_COLUMNS)
    .eq("clerk_user_id", clerkUserId)
    .order("reported_at", { ascending: false });
  if (error || !data) throw new Error(`Gagal membaca laporan: ${error?.message}`);
  return data.map(toReport);
}

export function forgetReportsInMemory(clerkUserId: string): void {
  for (let i = memoryReports.length - 1; i >= 0; i--) {
    if (memoryReports[i]!.clerkUserId === clerkUserId) memoryReports.splice(i, 1);
  }
}

export function resetCommunityStoreForTest() {
  memoryReports.length = 0;
  memoryShelters.length = 0;
}
