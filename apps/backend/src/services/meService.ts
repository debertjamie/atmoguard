import { createClerkClient } from "@clerk/backend";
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

const PLACEHOLDER_NAME = "AtmoGuard User";
const PLACEHOLDER_EMAIL_DOMAIN = "@users.atmoguard.local";

/**
 * Nama dan email asli dari Clerk, karena token sesi Clerk tidak membawa keduanya.
 * Nama mengikuti aturan yang sama dengan frontend (lib/session.tsx): nama lengkap, lalu bagian depan email.
 * Kosong bila CLERK_SECRET_KEY belum diisi atau Clerk gagal dihubungi, supaya profil tetap bisa dibuka.
 */
async function clerkIdentity(clerkUserId: string): Promise<{ nama?: string; email?: string }> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return {};
  try {
    const user = await createClerkClient({ secretKey }).users.getUser(clerkUserId);
    const email = user.primaryEmailAddress?.emailAddress;
    const nama = user.fullName || user.username || email?.split("@")[0];
    return { ...(nama ? { nama } : {}), ...(email ? { email } : {}) };
  } catch (err) {
    console.warn("[me] gagal mengambil identitas dari Clerk:", (err as Error).message);
    return {};
  }
}

function hasPlaceholderIdentity(row: Pick<UserRow, "nama" | "email">): boolean {
  return row.nama === PLACEHOLDER_NAME || row.email === "" || row.email.endsWith(PLACEHOLDER_EMAIL_DOMAIN);
}

/** Isi nama dan email placeholder dari Clerk. Gagal menyimpan tidak menghentikan profil. */
async function fillIdentity(clerkUserId: string, row: UserRow): Promise<UserRow> {
  const identity = await clerkIdentity(clerkUserId);
  if (!identity.nama && !identity.email) return row;
  const { error } = await getSupabaseClient().from("users").update(identity).eq("clerk_user_id", clerkUserId);
  if (error) {
    console.warn("[me] gagal menyimpan identitas dari Clerk:", error.message);
    return row;
  }
  return { ...row, ...identity };
}

/** Baris users milik akun Clerk ini, dibuat bila belum ada. Nama dan email placeholder diisi dari Clerk. */
async function findOrCreateUser(clerkUserId: string, email?: string): Promise<UserRow> {
  const supabase = getSupabaseClient();
  const find = () =>
    supabase.from("users").select(USER_COLUMNS).eq("clerk_user_id", clerkUserId).maybeSingle();

  const { data: existing, error } = await find();
  if (error) throw new Error(`Gagal membaca pengguna: ${error.message}`);
  if (existing) return hasPlaceholderIdentity(existing) ? fillIdentity(clerkUserId, existing) : existing;

  // Beranda memanggil profil dan favorit bersamaan, jadi dua permintaan bisa membuat baris yang sama.
  const { error: insertError } = await supabase
    .from("users")
    .upsert(
      { clerk_user_id: clerkUserId, nama: PLACEHOLDER_NAME, email: email ?? `${clerkUserId}${PLACEHOLDER_EMAIL_DOMAIN}` },
      { onConflict: "clerk_user_id", ignoreDuplicates: true },
    );
  if (insertError) throw new Error(`Gagal membuat pengguna: ${insertError.message}`);

  const { data: created, error: readError } = await find();
  if (readError || !created) throw new Error(`Gagal membaca pengguna baru: ${readError?.message}`);
  return hasPlaceholderIdentity(created) ? fillIdentity(clerkUserId, created) : created;
}

/** Baris users ke Profile. Nilai teksnya dijaga validasi kontrak saat disimpan lewat PATCH /me/profile. */
function prefsFromJson(value: Json): NotificationPrefs {
  const prefs = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return { ...DEFAULT_PREFS, ...(prefs as Partial<NotificationPrefs>) };
}

export function profileFromRow(row: UserRow, email?: string): Profile {
  return {
    displayName: row.nama || "AtmoGuard User",
    email: email ?? (row.email || "pengguna@atmoguard.local"),
    conditions: (row.conditions.length > 0 ? row.conditions : ["none"]) as HealthCondition[],
    threshold: row.alert_threshold as Profile["threshold"],
    prefs: prefsFromJson(row.prefs),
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

/** Pilihan notifikasi tiap akun, untuk Web Push. Akun yang belum punya profil memakai nilai bawaan. */
export async function notificationPrefsByUser(clerkUserIds: string[]): Promise<Map<string, NotificationPrefs>> {
  const prefs = new Map(clerkUserIds.map((id) => [id, profilesByUser.get(id)?.prefs ?? { ...DEFAULT_PREFS }]));
  if (!isSupabaseConfigured() || clerkUserIds.length === 0) return prefs;
  const { data, error } = await getSupabaseClient()
    .from("users")
    .select("clerk_user_id, prefs")
    .in("clerk_user_id", clerkUserIds);
  // Lebih baik tidak mengirim sama sekali daripada mengabaikan notifikasi yang dimatikan pengguna.
  if (error || !data) throw new Error(`Gagal membaca pilihan notifikasi: ${error?.message}`);
  for (const row of data) if (row.clerk_user_id) prefs.set(row.clerk_user_id, prefsFromJson(row.prefs));
  return prefs;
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
    // Kota yang belum punya data tetap tampil tanpa angka, daftar lainnya tidak ikut gagal.
    getLatestReadingRepo(locationId).catch(() => null),
  ]);
  if (!location) return null;
  return {
    id: position + 1,
    location,
    current: reading && { aqi: reading.aqi, category: reading.category, observedAt: reading.observedAt, stale: reading.stale },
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
