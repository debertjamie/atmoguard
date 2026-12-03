import { getPgPool, isPgConfigured } from "../config/pg";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";

export interface DbUserRow {
  user_id: number;
  clerk_user_id: string | null;
  nama: string;
  email: string;
  created_at: string;
}

/**
 * Lazily ensures a Clerk-authenticated user exists in the Supabase `users` table.
 * Returns null when Supabase is not configured (local/offline fallback).
 */
export async function ensureUserByClerkId(
  clerkUserId: string,
  email?: string,
  displayName?: string,
): Promise<DbUserRow | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = getSupabaseClient();
  const { data: existing } = await supabase
    .from("users")
    .select("user_id, clerk_user_id, nama, email, created_at")
    .eq("clerk_user_id", clerkUserId)
    .maybeSingle();

  if (existing) return existing;

  const { data: created, error } = await supabase
    .from("users")
    .insert({
      clerk_user_id: clerkUserId,
      nama: displayName ?? "AtmoGuard User",
      email: email ?? `${clerkUserId}@users.atmoguard.local`,
    })
    .select("user_id, clerk_user_id, nama, email, created_at")
    .single();

  if (error || !created) return null;
  return created;
}

export async function listDbFavoriteLocationIds(
  userId: number,
): Promise<number[] | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("favorite_locations")
    .select("location_id")
    .eq("user_id", userId);

  if (error || !data) return null;
  return data.map((row) => row.location_id);
}

export async function insertDbFavorite(
  userId: number,
  locationId: number,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("favorite_locations")
    .insert({ user_id: userId, location_id: locationId });

  return !error;
}

export async function deleteDbFavorite(
  userId: number,
  locationId: number,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("favorite_locations")
    .delete()
    .eq("user_id", userId)
    .eq("location_id", locationId);

  return !error;
}

export async function deleteDbUserByClerkId(
  clerkUserId: string,
): Promise<boolean> {
  if (isPgConfigured()) {
    try {
      await getPgPool().query(
        "DELETE FROM users WHERE clerk_user_id = $1",
        [clerkUserId],
      );
      return true;
    } catch {
      return false;
    }
  }

  if (!isSupabaseConfigured()) return false;

  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("users")
    .delete()
    .eq("clerk_user_id", clerkUserId);

  return !error;
}
