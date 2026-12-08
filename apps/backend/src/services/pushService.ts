import {
  AQI_CATEGORIES,
  type AqiCategory,
  type AqiReading,
  categoryForAqi,
  type Location,
  type NotificationPrefs,
  type PushSubscriptionBody,
  type WeeklyReportResponse,
} from "@atmoguard/shared";
import webpush from "web-push";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { findLocationByIdRepo, getLatestReadingRepo } from "../db/aqiRepo";
import { type FamilyAlertTarget, listFamilyAlertTargets, setFamilyAlertKey } from "./familyService";
import { notificationPrefsByUser } from "./meService";
import { projectAqi } from "./mlClient";
import { weeklyReport } from "./reportService";

export interface StoredSubscription {
  endpoint: string;
  clerkUserId: string;
  p256dh: string;
  auth: string;
  locationId: number;
  threshold: PushSubscriptionBody["threshold"];
  lastAlertKey: string | null;
}

/** Dipakai bila Supabase belum dikonfigurasi (pengembangan lokal dan tes). */
const memory = new Map<string, StoredSubscription>();

function db() {
  return isSupabaseConfigured() ? getSupabaseClient() : null;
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
  return data.map((r) => ({
    endpoint: r.endpoint,
    clerkUserId: r.clerk_user_id,
    p256dh: r.p256dh,
    auth: r.auth,
    locationId: r.location_id,
    // Kolomnya TEXT, nilainya dijaga CHECK di migrasi 002.
    threshold: r.threshold as PushSubscriptionBody["threshold"],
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
  const { error } = await supabase.from(TABLE).update({ last_alert_key: key }).eq("endpoint", endpoint);
  // Tanpa kunci ini, peringatan yang sama terkirim lagi setiap jam, jadi kegagalannya harus terlihat di log.
  if (error) console.error("Gagal menyimpan last_alert_key", error.message);
}

async function removeEndpoint(endpoint: string) {
  const supabase = db();
  if (!supabase) {
    memory.delete(endpoint);
    return;
  }
  const { error } = await supabase.from(TABLE).delete().eq("endpoint", endpoint);
  if (error) console.error("Gagal menghapus langganan push yang sudah dicabut", error.message);
}

export function forgetSubscriptionsInMemory(clerkUserId: string): void {
  for (const [endpoint, sub] of memory) if (sub.clerkUserId === clerkUserId) memory.delete(endpoint);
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
) => Promise<{ location: Location | null; reading: AqiReading | null }>;

const sendWebPush: PushSender = async (sub, payload) => {
  webpush.setVapidDetails(vapidSubject(), process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
    TTL: 3 * 60 * 60, // Peringatan lebih dari 3 jam sudah tidak berguna.
    urgency: "high",
  });
};

export type AqiProjector = (location: Location) => Promise<number | null>;

const readAir: AirReader = async (locationId) => {
  const location = await findLocationByIdRepo(locationId);
  try {
    return { location, reading: await getLatestReadingRepo(locationId) };
  } catch (err) {
    // Kota tanpa data dilewati, kota lain tetap diperiksa.
    console.warn("[alerts] data kota %d tidak tersedia: %s", locationId, (err as Error).message);
    return { location, reading: null };
  }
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
  /** Peringatan untuk anggota keluarga, ikut dihitung di `sent`. */
  familySent: number;
  removed: number;
  failed: number;
}

type Delivery = "sent" | "removed" | "failed";

async function deliver(send: PushSender, sub: StoredSubscription, payload: string): Promise<Delivery> {
  try {
    await send(sub, payload);
    return "sent";
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      // Langganan sudah dicabut di browser.
      await removeEndpoint(sub.endpoint);
      return "removed";
    }
    console.error("Gagal mengirim push", status, (err as Error).message);
    return "failed";
  }
}

function isFresh(reading: AqiReading, now: number) {
  // Data lama (atau data contoh saat tabel kosong) tidak boleh memicu peringatan.
  return !reading.stale && now - Date.parse(reading.observedAt) <= MAX_AGE_MS;
}

function reaches(category: AqiCategory, threshold: StoredSubscription["threshold"]) {
  return AQI_CATEGORIES.indexOf(category) >= AQI_CATEGORIES.indexOf(threshold);
}

/**
 * Mengirim peringatan ke setiap browser yang kotanya melewati batas, bila "Peringatan Udara" menyala.
 * Bila belum melewati batas, proyeksi 3 jam dipakai untuk "Peringatan Prakiraan".
 * Pukul 07.00 WIB dikirim "Ringkasan Pagi", dan setiap Senin "Laporan Mingguan", bagi yang menyalakannya.
 * Satu peringatan per kota dan kategori setiap hari, dengan `tag` yang sama dengan peringatan di aplikasi
 * (apps/frontend/src/lib/alerts.ts) supaya notifikasinya tidak dobel.
 * Setelah itu, peringatan mode keluarga dikirim ke semua browser milik pengasuhnya.
 */
export async function runAirAlerts(
  send: PushSender = sendWebPush,
  read: AirReader = readAir,
  now = Date.now(),
  family: () => Promise<FamilyAlertTarget[]> = listFamilyAlertTargets,
  project: AqiProjector = projectAqi,
  prefsOf: (clerkUserIds: string[]) => Promise<Map<string, NotificationPrefs>> = notificationPrefsByUser,
  report: (clerkUserId: string, locationId: number, now: number) => Promise<WeeklyReportResponse> = weeklyReport,
): Promise<AirAlertResult> {
  const subs = await listSubscriptions();
  const result: AirAlertResult = { subscriptions: subs.length, sent: 0, familySent: 0, removed: 0, failed: 0 };
  if (subs.length === 0) return result;
  const prefs = await prefsOf([...new Set(subs.map((s) => s.clerkUserId))]);

  // Kota yang sama cukup dibaca sekali untuk pengguna dan anggota keluarga.
  const airByLocation = new Map<number, Awaited<ReturnType<AirReader>>>();
  const readOnce = async (locationId: number) => {
    if (!airByLocation.has(locationId)) airByLocation.set(locationId, await read(locationId));
    return airByLocation.get(locationId)!;
  };

  // Langganan yang sudah dicabut tidak dicoba lagi di bagian mode keluarga.
  const gone = new Set<string>();

  const byLocation = new Map<number, StoredSubscription[]>();
  for (const sub of subs) byLocation.set(sub.locationId, [...(byLocation.get(sub.locationId) ?? []), sub]);

  for (const [locationId, group] of byLocation) {
    const { location, reading } = await readOnce(locationId);
    if (!location || !reading || !isFresh(reading, now)) continue;

    const category = categoryForAqi(reading.aqi);
    const key = `${wibDate(now)}-${locationId}-${category}`;
    const payload = JSON.stringify({
      title: `Udara di ${location.name}: ${TEXT[category].label}`,
      body: `AQI ${reading.aqi}. ${TEXT[category].advice}`,
      tag: key,
      url: "/peringatan",
    });

    // Proyeksi 3 jam dari service ML, diambil sekali per kota hanya bila ada yang belum melewati batasnya.
    let projected: number | null | undefined;

    for (const sub of group) {
      const wants = prefs.get(sub.clerkUserId);
      let alertKey = key;
      let alertPayload = payload;
      if (reaches(category, sub.threshold)) {
        if (!wants?.realtime) continue;
      } else {
        if (!wants?.forecast) continue;
        if (projected === undefined) projected = await project(location);
        if (projected === null) continue;
        const coming = categoryForAqi(projected);
        if (!reaches(coming, sub.threshold) || AQI_CATEGORIES.indexOf(coming) <= AQI_CATEGORIES.indexOf(category)) continue;
        alertKey = `${wibDate(now)}-${locationId}-proyeksi-${coming}`;
        alertPayload = JSON.stringify({
          title: `Udara di ${location.name} diperkirakan memburuk`,
          body: `Dalam 3 jam AQI bisa sekitar ${projected} (${TEXT[coming].label}). ${TEXT[coming].advice}`,
          tag: alertKey,
          url: "/peringatan",
        });
      }
      if (sub.lastAlertKey === alertKey) continue;
      const outcome = await deliver(send, sub, alertPayload);
      result[outcome]++;
      if (outcome === "sent") await setLastAlertKey(sub.endpoint, alertKey);
      if (outcome === "removed") gone.add(sub.endpoint);
    }
  }

  // Ringkasan Pagi dan Laporan Mingguan. Cron berjalan setiap jam, jadi cukup di jam 07 WIB.
  // shortcut: tanpa kunci di database, cron yang jalan dua kali di jam itu mengirim ulang (tag yang sama membuat
  // browser menimpanya), tambahkan kolom kunci bila itu mengganggu.
  const wib = new Date(now + 7 * 3_600_000);
  if (wib.getUTCHours() === 7) {
    const summary = async (sub: StoredSubscription, payload: object) => {
      const outcome = await deliver(send, sub, JSON.stringify(payload));
      result[outcome]++;
      if (outcome === "removed") gone.add(sub.endpoint);
    };
    for (const sub of subs) {
      const wants = prefs.get(sub.clerkUserId);
      const { location, reading } = await readOnce(sub.locationId);
      if (!location) continue;
      if (wants?.daily && reading && isFresh(reading, now) && !gone.has(sub.endpoint)) {
        const category = categoryForAqi(reading.aqi);
        await summary(sub, {
          title: `Ringkasan pagi di ${location.name}: ${TEXT[category].label}`,
          body: `AQI ${reading.aqi}. ${TEXT[category].advice}`,
          tag: `${wibDate(now)}-pagi-${sub.locationId}`,
          url: "/beranda",
        });
      }
      if (wib.getUTCDay() === 1 && wants?.weekly && !gone.has(sub.endpoint)) {
        const { averageAqi } = await report(sub.clerkUserId, sub.locationId, now);
        if (averageAqi === null) continue;
        await summary(sub, {
          title: "Laporan mingguanmu sudah siap",
          body: `Rata-rata AQI 7 hari terakhir di ${location.name}: ${averageAqi} (${TEXT[categoryForAqi(averageAqi)].label}).`,
          tag: `${wibDate(now)}-mingguan-${sub.locationId}`,
          url: "/laporan",
        });
      }
    }
  }

  // Mode keluarga: peringatan dikirim ke pengasuh, batasnya milik anggota keluarga itu.
  const subsByUser = new Map<string, StoredSubscription[]>();
  for (const sub of subs) subsByUser.set(sub.clerkUserId, [...(subsByUser.get(sub.clerkUserId) ?? []), sub]);

  for (const member of await family()) {
    const targets = subsByUser.get(member.clerkUserId);
    if (!targets) continue;
    const { location, reading } = await readOnce(member.locationId);
    if (!location || !reading || !isFresh(reading, now)) continue;
    const category = categoryForAqi(reading.aqi);
    const key = `${wibDate(now)}-family-${member.id}-${category}`;
    if (!reaches(category, member.threshold) || member.lastAlertKey === key) continue;

    const payload = JSON.stringify({
      title: `Udara di kota ${member.name}: ${TEXT[category].label}`,
      body: `${location.name}, AQI ${reading.aqi}. Ingatkan ${member.name} untuk menjaga diri.`,
      tag: key,
      url: "/keluarga",
    });
    let delivered = false;
    for (const sub of targets.filter((s) => !gone.has(s.endpoint))) {
      const outcome = await deliver(send, sub, payload);
      result[outcome]++;
      if (outcome === "sent") {
        result.familySent++;
        delivered = true;
      }
      if (outcome === "removed") gone.add(sub.endpoint);
    }
    if (delivered) await setFamilyAlertKey(member.id, key);
  }
  return result;
}
