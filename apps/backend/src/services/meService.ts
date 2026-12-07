import type {
  Favorite,
  HealthCondition,
  NotificationPrefs,
  Profile,
  UpdateProfileBody,
} from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { findLocationByIdRepo, getLatestReadingRepo } from "../db/aqiRepo";
import type { Json } from "../types/database.types";

const MAX_FAVORITES = 10;

/** Sama dengan nilai bawaan kolom users.prefs di migrasi 005. */
const DEFAULT_PREFS: NotificationPrefs = { realtime: true, daily: true, forecast: true, weekly: false };

/** Dipakai bila Supabase belum dikonfigurasi (pengembangan lokal dan tes). */
const profilesByUser = new Map<string, Profile>();
const favoritesByUser = new Map<string, number[]>();

/** Profil baru: belum onboarding, supaya frontend menampilkan layar onboarding lebih dulu. */
function newProfile(email?: string): Profile {
  return {
    displayName: "AtmoGuard User",
    email: email ?? "pengguna@atmoguard.local",
    conditions: ["none"],
    threshold: "sensitive",
    prefs: { ...DEFAULT_PREFS },
    onboarded: false,
    createdAt: new Date().toISOString(),
  };
}

// --- Tabel users ---

const USER_COLUMNS = "user_id, nama, email, conditions, alert_threshold, prefs, onboarded, created_at";

interface UserRow {
  user_id: number;
  nama: string;
  email: string;
  conditions: string[];
  alert_threshold: string;
  prefs: Json;
  onboarded: boolean;
  created_at: string;
}

/** Baris users milik akun Clerk ini, dibuat bila belum ada. */
async function findOrCreateUser(clerkUserId: string, email?: string): Promise<UserRow> {
  const supabase = getSupabaseClient();
  const find = () =>
    supabase.from("users").select(USER_COLUMNS).eq("clerk_user_id", clerkUserId).maybeSingle();

  const { data: existing, error } = await find();
  if (error) throw new Error(`Gagal membaca pengguna: ${error.message}`);
  if (existing) return existing;

  // Beranda memanggil profil dan favorit bersamaan, jadi dua permintaan bisa membuat baris yang sama.
  const { error: insertError } = await supabase
    .from("users")
    .upsert(
      { clerk_user_id: clerkUserId, nama: "AtmoGuard User", email: email ?? `${clerkUserId}@users.atmoguard.local` },
      { onConflict: "clerk_user_id", ignoreDuplicates: true },
    );
  if (insertError) throw new Error(`Gagal membuat pengguna: ${insertError.message}`);

  const { data: created, error: readError } = await find();
  if (readError || !created) throw new Error(`Gagal membaca pengguna baru: ${readError?.message}`);
  return created;
}

/** Baris users ke Profile. Nilai teksnya dijaga validasi kontrak saat disimpan lewat PATCH /me/profile. */
export function profileFromRow(row: UserRow, email?: string): Profile {
  const prefs = row.prefs && typeof row.prefs === "object" && !Array.isArray(row.prefs) ? row.prefs : {};
  return {
    displayName: row.nama || "AtmoGuard User",
    email: email ?? (row.email || "pengguna@atmoguard.local"),
    conditions: (row.conditions.length > 0 ? row.conditions : ["none"]) as HealthCondition[],
    threshold: row.alert_threshold as Profile["threshold"],
    prefs: { ...DEFAULT_PREFS, ...(prefs as Partial<NotificationPrefs>) },
    onboarded: row.onboarded,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function applyPatch(current: Profile, patch: UpdateProfileBody): Profile {
  return {
    ...current,
    ...(patch.conditions !== undefined ? { conditions: patch.conditions } : {}),
    ...(patch.threshold !== undefined ? { threshold: patch.threshold } : {}),
    ...(patch.onboarded !== undefined ? { onboarded: patch.onboarded } : {}),
    prefs: { ...current.prefs, ...(patch.prefs ?? {}) },
  };
}

// --- Profil ---

export async function getProfile(clerkUserId: string, email?: string): Promise<Profile> {
  if (!isSupabaseConfigured()) {
    const profile = profilesByUser.get(clerkUserId) ?? newProfile(email);
    profilesByUser.set(clerkUserId, profile);
    return profile;
  }
  return profileFromRow(await findOrCreateUser(clerkUserId, email), email);
}

export async function updateProfile(
  clerkUserId: string,
  patch: UpdateProfileBody,
  email?: string,
): Promise<Profile> {
  const updated = applyPatch(await getProfile(clerkUserId, email), patch);
  if (!isSupabaseConfigured()) {
    profilesByUser.set(clerkUserId, updated);
    return updated;
  }
  const { error } = await getSupabaseClient()
    .from("users")
    .update({
      conditions: updated.conditions,
      alert_threshold: updated.threshold,
      prefs: updated.prefs,
      onboarded: updated.onboarded,
    })
    .eq("clerk_user_id", clerkUserId);
  if (error) throw new Error(`Gagal menyimpan profil: ${error.message}`);
  return updated;
}

// --- Kota favorit ---

async function favoriteIds(clerkUserId: string): Promise<{ userId: number | null; ids: number[] }> {
  if (!isSupabaseConfigured()) return { userId: null, ids: favoritesByUser.get(clerkUserId) ?? [] };
  const { user_id } = await findOrCreateUser(clerkUserId);
  const { data, error } = await getSupabaseClient()
    .from("favorite_locations")
    .select("location_id")
    .eq("user_id", user_id)
    .order("fav_id");
  if (error || !data) throw new Error(`Gagal membaca kota favorit: ${error?.message}`);
  return { userId: user_id, ids: data.map((r) => r.location_id) };
}

/** Kota dan AQI terbarunya. `null` bila kotanya sudah tidak ada di tabel locations. */
async function toFavorite(locationId: number, position: number): Promise<Favorite | null> {
  const [location, reading] = await Promise.all([
    findLocationByIdRepo(locationId),
    getLatestReadingRepo(locationId),
  ]);
  if (!location) return null;
  return {
    id: position + 1,
    location,
    current: { aqi: reading.aqi, category: reading.category, observedAt: reading.observedAt, stale: reading.stale },
  };
}

export async function getFavorites(clerkUserId: string): Promise<Favorite[]> {
  const { ids } = await favoriteIds(clerkUserId);
  const favorites = await Promise.all(ids.map((id, i) => toFavorite(id, i)));
  return favorites.filter((f): f is Favorite => f !== null);
}

export type AddFavoriteResult =
  | { ok: true; favorite: Favorite }
  | {
      ok: false;
      status: 404 | 409 | 400;
      code: "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST";
      message: string;
    };

export async function addFavorite(clerkUserId: string, locationId: number): Promise<AddFavoriteResult> {
  const { userId, ids } = await favoriteIds(clerkUserId);
  if (ids.includes(locationId)) {
    return { ok: false, status: 409, code: "CONFLICT", message: "Lokasi sudah ada di daftar favorit" };
  }
  if (ids.length >= MAX_FAVORITES) {
    return { ok: false, status: 400, code: "BAD_REQUEST", message: `Maksimal ${MAX_FAVORITES} lokasi favorit` };
  }
  const favorite = await toFavorite(locationId, ids.length);
  if (!favorite) return { ok: false, status: 404, code: "NOT_FOUND", message: "Lokasi tidak ditemukan" };

  if (userId === null) {
    favoritesByUser.set(clerkUserId, [...ids, locationId]);
  } else {
    const { error } = await getSupabaseClient()
      .from("favorite_locations")
      .insert({ user_id: userId, location_id: locationId });
    if (error) throw new Error(`Gagal menyimpan kota favorit: ${error.message}`);
  }
  return { ok: true, favorite };
}

/** `false` bila kota itu tidak ada di daftar favorit. */
export async function removeFavorite(clerkUserId: string, locationId: number): Promise<boolean> {
  const { userId, ids } = await favoriteIds(clerkUserId);
  if (!ids.includes(locationId)) return false;
  if (userId === null) {
    favoritesByUser.set(clerkUserId, ids.filter((id) => id !== locationId));
    return true;
  }
  const { error } = await getSupabaseClient()
    .from("favorite_locations")
    .delete()
    .eq("user_id", userId)
    .eq("location_id", locationId);
  if (error) throw new Error(`Gagal menghapus kota favorit: ${error.message}`);
  return true;
}

export function forgetProfileInMemory(clerkUserId: string): void {
  profilesByUser.delete(clerkUserId);
  favoritesByUser.delete(clerkUserId);
}

export function resetMeStoreForTest(): void {
  profilesByUser.clear();
  favoritesByUser.clear();
}
