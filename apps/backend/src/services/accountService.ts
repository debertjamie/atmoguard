import { createClerkClient } from "@clerk/backend";
import type { UserExportResponse } from "@atmoguard/shared";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { forgetCheckinsInMemory, listCheckins } from "./checkinService";
import { forgetReportsInMemory, listMyReports } from "./communityService";
import { forgetFamilyInMemory, listFamily } from "./familyService";
import { forgetProfileInMemory, getFavorites, getProfile } from "./meService";
import { forgetSubscriptionsInMemory } from "./pushService";

/** Semua data pribadi akun ini (hak akses data, UU PDP). */
export async function exportAccount(clerkUserId: string, email?: string): Promise<UserExportResponse> {
  const [profile, favorites, family, checkins, reports] = await Promise.all([
    getProfile(clerkUserId, email),
    getFavorites(clerkUserId),
    listFamily(clerkUserId),
    listCheckins(clerkUserId),
    listMyReports(clerkUserId),
  ]);
  return { exportedAt: new Date().toISOString(), profile, favorites, family, checkins, reports };
}

async function deleteClerkUser(clerkUserId: string): Promise<void> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return;
  await createClerkClient({ secretKey }).users.deleteUser(clerkUserId);
}

/**
 * Menghapus semua data pribadi akun ini, lalu akun Clerk-nya (hak hapus data, UU PDP).
 * Bila penghapusan di database gagal, fungsi ini melempar galat dan akun Clerk tidak disentuh,
 * supaya pengguna tidak diberi tahu datanya terhapus padahal masih tersimpan.
 */
export async function deleteAccount(clerkUserId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    forgetProfileInMemory(clerkUserId);
    forgetFamilyInMemory(clerkUserId);
    forgetCheckinsInMemory(clerkUserId);
    forgetReportsInMemory(clerkUserId);
    forgetSubscriptionsInMemory(clerkUserId);
  } else {
    const supabase = getSupabaseClient();
    // Dua tabel ini memakai clerk_user_id tanpa foreign key, jadi tidak ikut terhapus bersama baris users.
    for (const table of ["push_subscriptions", "citizen_reports"] as const) {
      const { error } = await supabase.from(table).delete().eq("clerk_user_id", clerkUserId);
      if (error) throw new Error(`Gagal menghapus ${table}: ${error.message}`);
    }
    // Favorit, anggota keluarga, catatan gejala, dan batas pribadi ikut terhapus lewat ON DELETE CASCADE.
    const { error } = await supabase.from("users").delete().eq("clerk_user_id", clerkUserId);
    if (error) throw new Error(`Gagal menghapus pengguna: ${error.message}`);
  }
  // Tanpa CLERK_SECRET_KEY (tes dan pengembangan lokal) hanya data di AtmoGuard yang dihapus.
  await deleteClerkUser(clerkUserId);
}
