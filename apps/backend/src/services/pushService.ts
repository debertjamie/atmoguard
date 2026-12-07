import {
  AQI_CATEGORIES,
  type AqiCategory,
  type AqiReading,
  categoryForAqi,
  type Location,
  type PushSubscriptionBody,
} from "@atmoguard/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { findLocationByIdRepo, getLatestReadingRepo } from "../db/aqiRepo";

export interface StoredSubscription {
  endpoint: string;
  clerkUserId: string;
  p256dh: string;
  auth: string;
  locationId: number;
  threshold: PushSubscriptionBody["threshold"];
  lastAlertKey: string | null;
}

interface Row {
  endpoint: string;
  clerk_user_id: string;
  p256dh: string;
  auth: string;
  location_id: number;
  threshold: PushSubscriptionBody["threshold"];
  last_alert_key: string | null;
}

/** Dipakai bila Supabase belum dikonfigurasi (pengembangan lokal dan tes). */
const memory = new Map<string, StoredSubscription>();

// shortcut: client tanpa tipe karena database.types.ts belum memuat push_subscriptions, generate ulang tipenya setelah migrasi 002 dijalankan.
function db(): SupabaseClient | null {
  return isSupabaseConfigured()
    ? (getSupabaseClient() as unknown as SupabaseClient)
    : null;
}

const TABLE = "push_subscriptions";

export async function saveSubscription(
  clerkUserId: string,
  body: PushSubscriptionBody,
): Promise<boolean> {
  const supabase = db();
  if (!supabase) {
    const previous = memory.get(body.endpoint);
    memory.set(body.endpoint, {
      endpoint: body.endpoint,
      clerkUserId,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      locationId: body.locationId,
      threshold: body.threshold,
      lastAlertKey: previous?.lastAlertKey ?? null,
    });
    return true;
  }

  // Browser yang sama bisa dipakai akun lain setelah keluar, jadi pemiliknya ikut diperbarui.
  const { error } = await supabase.from(TABLE).upsert(
    {
      endpoint: body.endpoint,
      clerk_user_id: clerkUserId,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      location_id: body.locationId,
      threshold: body.threshold,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );
  if (error) console.error("Gagal menyimpan langganan push", error.message);
  return !error;
}

export async function deleteSubscription(
  clerkUserId: string,
  endpoint: string,
): Promise<boolean> {
  const supabase = db();
  if (!supabase) {
    if (memory.get(endpoint)?.clerkUserId === clerkUserId) memory.delete(endpoint);
    return true;
  }
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq("endpoint", endpoint)
    .eq("clerk_user_id", clerkUserId);
  return !error;
}

async function listSubscriptions(): Promise<StoredSubscription[]> {
  const supabase = db();
  if (!supabase) return [...memory.values()];
  const { data, error } = await supabase
    .from(TABLE)
    .select("endpoint, clerk_user_id, p256dh, auth, location_id, threshold, last_alert_key");
  if (error || !data) throw new Error(`Gagal membaca langganan push: ${error?.message}`);
  return (data as Row[]).map((r) => ({
    endpoint: r.endpoint,
    clerkUserId: r.clerk_user_id,
    p256dh: r.p256dh,
    auth: r.auth,
    locationId: r.location_id,
    threshold: r.threshold,
    lastAlertKey: r.last_alert_key,
  }));
}

async function setLastAlertKey(endpoint: string, key: string) {
  const supabase = db();
  if (!supabase) {
    const sub = memory.get(endpoint);
    if (sub) sub.lastAlertKey = key;
    return;
  }
  await supabase.from(TABLE).update({ last_alert_key: key }).eq("endpoint", endpoint);
}

async function removeEndpoint(endpoint: string) {
  const supabase = db();
  if (!supabase) {
    memory.delete(endpoint);
    return;
  }
  await supabase.from(TABLE).delete().eq("endpoint", endpoint);
}

export function resetPushStoreForTest() {
  memory.clear();
}

// --- Pengiriman ---

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || null;
}

/** Subjek wajib berupa URL https atau mailto. Default: alamat web AtmoGuard dari CORS_ORIGIN. */
function vapidSubject() {
  const httpsOrigin = (process.env.CORS_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim())
    .find((o) => o.startsWith("https://"));
  return process.env.VAPID_SUBJECT || httpsOrigin || "mailto:atmoguard@localhost";
}

export function isPushConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export type PushSender = (sub: StoredSubscription, payload: string) => Promise<void>;
export type AirReader = (
  locationId: number,
) => Promise<{ location: Location | null; reading: AqiReading }>;

const sendWebPush: PushSender = async (sub, payload) => {
  webpush.setVapidDetails(vapidSubject(), process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
    TTL: 3 * 60 * 60, // Peringatan lebih dari 3 jam sudah tidak berguna.
    urgency: "high",
  });
};

const readAir: AirReader = async (locationId) => {
  const [location, reading] = await Promise.all([
    findLocationByIdRepo(locationId),
    getLatestReadingRepo(locationId),
  ]);
  return { location, reading };
};

/** Sama dengan teks di apps/frontend/src/lib/aqi.ts. */
const TEXT: Record<AqiCategory, { label: string; advice: string }> = {
  good: { label: "Baik", advice: "Aman untuk beraktivitas di luar ruangan seperti biasa." },
  moderate: {
    label: "Sedang",
    advice: "Kualitas udara sedikit menurun. Orang yang sangat sensitif sebaiknya berhati-hati.",
  },
  sensitive: {
    label: "Tidak Sehat bagi Kelompok Sensitif",
    advice: "Kelompok sensitif dapat terdampak. Kurangi aktivitas berat di luar ruangan.",
  },
  unhealthy: {
    label: "Tidak Sehat",
    advice: "Semua orang dapat merasakan dampaknya. Kurangi aktivitas di luar dan pakai masker.",
  },
  hazardous: {
    label: "Berbahaya",
    advice: "Tingkat darurat kesehatan. Tetap di dalam ruangan dengan udara yang tersaring.",
  },
};

const MAX_AGE_MS = 3 * 60 * 60 * 1000;

function wibDate(time: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(time);
}

export interface AirAlertResult {
  subscriptions: number;
  sent: number;
  removed: number;
  failed: number;
}

/**
 * Mengirim peringatan ke setiap browser yang kotanya melewati batas.
 * Satu peringatan per kota dan kategori setiap hari, dengan `tag` yang sama dengan peringatan di aplikasi
 * (apps/frontend/src/lib/alerts.ts) supaya notifikasinya tidak dobel.
 */
export async function runAirAlerts(
  send: PushSender = sendWebPush,
  read: AirReader = readAir,
  now = Date.now(),
): Promise<AirAlertResult> {
  const subs = await listSubscriptions();
  const result: AirAlertResult = { subscriptions: subs.length, sent: 0, removed: 0, failed: 0 };

  const byLocation = new Map<number, StoredSubscription[]>();
  for (const sub of subs) byLocation.set(sub.locationId, [...(byLocation.get(sub.locationId) ?? []), sub]);

  for (const [locationId, group] of byLocation) {
    const { location, reading } = await read(locationId);
    // Data lama (atau data contoh saat tabel kosong) tidak boleh memicu peringatan.
    if (!location || reading.stale || now - Date.parse(reading.observedAt) > MAX_AGE_MS) continue;

    const category = categoryForAqi(reading.aqi);
    const key = `${wibDate(now)}-${locationId}-${category}`;
    const payload = JSON.stringify({
      title: `Udara di ${location.name}: ${TEXT[category].label}`,
      body: `AQI ${reading.aqi}. ${TEXT[category].advice}`,
      tag: key,
      url: "/peringatan",
    });

    for (const sub of group) {
      if (AQI_CATEGORIES.indexOf(category) < AQI_CATEGORIES.indexOf(sub.threshold)) continue;
      if (sub.lastAlertKey === key) continue;
      try {
        await send(sub, payload);
        await setLastAlertKey(sub.endpoint, key);
        result.sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // Langganan sudah dicabut di browser.
          await removeEndpoint(sub.endpoint);
          result.removed++;
        } else {
          console.error("Gagal mengirim push", status, (err as Error).message);
          result.failed++;
        }
      }
    }
  }
  return result;
}
