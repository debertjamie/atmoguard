import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types/database.types";

let cachedClient: SupabaseClient<Database> | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

export function getSupabaseClient(): SupabaseClient<Database> {
  if (cachedClient) return cachedClient;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Missing Supabase environment variables");
  }

  cachedClient = createClient<Database>(supabaseUrl, supabaseServiceKey);
  return cachedClient;
}

/** Untuk /health: `true` bila Supabase menjawab, atau bila memang belum dikonfigurasi (memakai memori). */
export async function isDatabaseReady(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  try {
    const { error } = await getSupabaseClient().from("locations").select("location_id").limit(1);
    return !error;
  } catch {
    return false;
  }
}
