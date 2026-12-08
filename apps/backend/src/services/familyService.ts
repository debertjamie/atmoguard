import {
  type FamilyMember,
  type FamilyMemberBody,
  type HealthCondition,
  MAX_FAMILY_MEMBERS,
  type UpdateFamilyMemberBody,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { findLocationByIdRepo, getLatestReadingRepo } from "../db/aqiRepo";
import { ensureUserByClerkId } from "../db/userRepo";

/** Anggota keluarga seperti disimpan, sebelum digabung dengan kota dan AQI-nya. */
interface StoredMember {
  id: number;
  name: string;
  locationId: number;
  conditions: HealthCondition[];
  threshold: FamilyMember["threshold"];
}

/** Target peringatan Web Push untuk mode keluarga (lihat runAirAlerts di pushService). */
export interface FamilyAlertTarget extends Pick<StoredMember, "id" | "name" | "locationId" | "threshold"> {
  clerkUserId: string;
  lastAlertKey: string | null;
}

/** Dipakai bila Supabase belum dikonfigurasi (pengembangan lokal dan tes). */
const memory = new Map<string, (StoredMember & { lastAlertKey: string | null })[]>();
let nextId = 1;

const COLUMNS = "link_id, member_name, location_id, conditions, threshold";

interface Row {
  link_id: number;
  member_name: string;
  location_id: number;
  conditions: string[];
  threshold: string;
}

// Nilai teksnya dijaga validasi kontrak saat disimpan dan CHECK di migrasi 006.
function fromRow(r: Row): StoredMember {
  return {
    id: r.link_id,
    name: r.member_name,
    locationId: r.location_id,
    conditions: (r.conditions.length > 0 ? r.conditions : ["none"]) as HealthCondition[],
    threshold: r.threshold as FamilyMember["threshold"],
  };
}

async function userId(clerkUserId: string): Promise<number> {
  const user = await ensureUserByClerkId(clerkUserId);
  if (!user) throw new Error("Gagal membaca pengguna");
  return user.user_id;
}

/** Anggota beserta kota dan AQI terbarunya. `null` bila kotanya sudah tidak ada di tabel locations. */
async function toMember(m: StoredMember): Promise<FamilyMember | null> {
  const [location, reading] = await Promise.all([
    findLocationByIdRepo(m.locationId),
    // Kota yang belum punya data tetap tampil tanpa angka, daftar lainnya tidak ikut gagal.
    getLatestReadingRepo(m.locationId).catch(() => null),
  ]);
  if (!location) return null;
  return {
    id: m.id,
    name: m.name,
    conditions: m.conditions,
    threshold: m.threshold,
    location,
    current: reading && { aqi: reading.aqi, category: reading.category, observedAt: reading.observedAt, stale: reading.stale },
  };
}

async function storedMembers(clerkUserId: string): Promise<StoredMember[]> {
  if (!isSupabaseConfigured()) return memory.get(clerkUserId) ?? [];
  const { data, error } = await getSupabaseClient()
    .from("family_links")
    .select(COLUMNS)
    .eq("caregiver_id", await userId(clerkUserId))
    .order("link_id");
  if (error || !data) throw new Error(`Gagal membaca anggota keluarga: ${error?.message}`);
  return data.map(fromRow);
}

export async function listFamily(clerkUserId: string): Promise<FamilyMember[]> {
  const members = await Promise.all((await storedMembers(clerkUserId)).map(toMember));
  return members.filter((m): m is FamilyMember => m !== null);
}

export type FamilyResult =
  | { ok: true; member: FamilyMember }
  | { ok: false; status: 400 | 404; code: "BAD_REQUEST" | "NOT_FOUND"; message: string };

const CITY_NOT_FOUND = { ok: false, status: 404, code: "NOT_FOUND", message: "Kota tidak ditemukan" } as const;
const MEMBER_NOT_FOUND = { ok: false, status: 404, code: "NOT_FOUND", message: "Anggota keluarga tidak ditemukan" } as const;

export async function addFamilyMember(clerkUserId: string, body: FamilyMemberBody): Promise<FamilyResult> {
  const existing = await storedMembers(clerkUserId);
  if (existing.length >= MAX_FAMILY_MEMBERS) {
    return { ok: false, status: 400, code: "BAD_REQUEST", message: `Maksimal ${MAX_FAMILY_MEMBERS} anggota keluarga` };
  }
  if (!(await findLocationByIdRepo(body.locationId))) return CITY_NOT_FOUND;

  let stored: StoredMember;
  if (!isSupabaseConfigured()) {
    stored = { id: nextId++, ...body };
    memory.set(clerkUserId, [...(memory.get(clerkUserId) ?? []), { ...stored, lastAlertKey: null }]);
  } else {
    const { data, error } = await getSupabaseClient()
      .from("family_links")
      .insert({
        caregiver_id: await userId(clerkUserId),
        member_name: body.name,
        location_id: body.locationId,
        conditions: body.conditions,
        threshold: body.threshold,
      })
      .select(COLUMNS)
      .single();
    if (error || !data) throw new Error(`Gagal menyimpan anggota keluarga: ${error?.message}`);
    stored = fromRow(data);
  }
  const member = await toMember(stored);
  return member ? { ok: true, member } : CITY_NOT_FOUND;
}

export async function updateFamilyMember(
  clerkUserId: string,
  id: number,
  patch: UpdateFamilyMemberBody,
): Promise<FamilyResult> {
  const current = (await storedMembers(clerkUserId)).find((m) => m.id === id);
  if (!current) return MEMBER_NOT_FOUND;
  if (patch.locationId !== undefined && !(await findLocationByIdRepo(patch.locationId))) return CITY_NOT_FOUND;
  const updated: StoredMember = { ...current, ...patch };

  if (!isSupabaseConfigured()) {
    // Kota atau batas yang berubah membuat peringatan hari ini boleh dikirim lagi.
    memory.set(
      clerkUserId,
      (memory.get(clerkUserId) ?? []).map((m) => (m.id === id ? { ...updated, lastAlertKey: null } : m)),
    );
  } else {
    const { error } = await getSupabaseClient()
      .from("family_links")
      .update({
        member_name: updated.name,
        location_id: updated.locationId,
        conditions: updated.conditions,
        threshold: updated.threshold,
        last_alert_key: null,
      })
      .eq("link_id", id)
      .eq("caregiver_id", await userId(clerkUserId));
    if (error) throw new Error(`Gagal mengubah anggota keluarga: ${error.message}`);
  }
  const member = await toMember(updated);
  return member ? { ok: true, member } : CITY_NOT_FOUND;
}

/** `false` bila anggota itu tidak ada atau bukan milik akun ini. */
export async function removeFamilyMember(clerkUserId: string, id: number): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    const list = memory.get(clerkUserId) ?? [];
    if (!list.some((m) => m.id === id)) return false;
    memory.set(clerkUserId, list.filter((m) => m.id !== id));
    return true;
  }
  const { data, error } = await getSupabaseClient()
    .from("family_links")
    .delete()
    .eq("link_id", id)
    .eq("caregiver_id", await userId(clerkUserId))
    .select("link_id");
  if (error) throw new Error(`Gagal menghapus anggota keluarga: ${error.message}`);
  return (data ?? []).length > 0;
}

// --- Peringatan ---

export async function listFamilyAlertTargets(): Promise<FamilyAlertTarget[]> {
  if (!isSupabaseConfigured()) {
    return [...memory].flatMap(([clerkUserId, list]) =>
      list.map(({ id, name, locationId, threshold, lastAlertKey }) => ({
        id,
        name,
        locationId,
        threshold,
        lastAlertKey,
        clerkUserId,
      })),
    );
  }
  const { data, error } = await getSupabaseClient()
    .from("family_links")
    .select("link_id, member_name, location_id, threshold, last_alert_key, users!inner(clerk_user_id)");
  if (error || !data) throw new Error(`Gagal membaca anggota keluarga: ${error?.message}`);
  return data.flatMap((r) =>
    r.users.clerk_user_id
      ? [
          {
            id: r.link_id,
            name: r.member_name,
            locationId: r.location_id,
            threshold: r.threshold as FamilyMember["threshold"],
            lastAlertKey: r.last_alert_key,
            clerkUserId: r.users.clerk_user_id,
          },
        ]
      : [],
  );
}

export async function setFamilyAlertKey(id: number, key: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    for (const list of memory.values()) {
      const member = list.find((m) => m.id === id);
      if (member) member.lastAlertKey = key;
    }
    return;
  }
  const { error } = await getSupabaseClient().from("family_links").update({ last_alert_key: key }).eq("link_id", id);
  // Tanpa kunci ini, peringatan yang sama terkirim lagi setiap jam, jadi kegagalannya harus terlihat di log.
  if (error) console.error("Gagal menyimpan last_alert_key keluarga", error.message);
}

export function forgetFamilyInMemory(clerkUserId: string): void {
  memory.delete(clerkUserId);
}

export function resetFamilyStoreForTest(): void {
  memory.clear();
  nextId = 1;
}
