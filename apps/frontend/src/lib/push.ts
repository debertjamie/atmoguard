"use client";

import { api } from "./api";

/** Langganan terakhir yang dikirim ke server: "endpoint|kota|batas". */
const SYNCED_KEY = "atmoguard.push";

export function isPushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration() {
  // Saat pengembangan service worker belum terdaftar (lihat AppShell), padahal push membutuhkannya.
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

async function send(sub: PushSubscription, locationId: number) {
  const { threshold } = await api("getProfile");
  const json = sub.toJSON();
  const synced = `${sub.endpoint}|${locationId}|${threshold}`;
  if (localStorage.getItem(SYNCED_KEY) === synced) return;
  await api("pushSubscriptions", {
    body: {
      endpoint: sub.endpoint,
      keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
      locationId,
      threshold,
    },
  });
  localStorage.setItem(SYNCED_KEY, synced);
}

/**
 * Meminta izin lalu berlangganan Web Push.
 * Hasil "unavailable" berarti server belum punya kunci VAPID: notifikasi hanya muncul selama aplikasi terbuka.
 */
export async function enablePush(locationId: number): Promise<"on" | "denied" | "unavailable"> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const { publicKey } = await api("pushPublicKey");
  if (!publicKey) return "unavailable";

  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
  localStorage.removeItem(SYNCED_KEY);
  await send(sub, locationId);
  return "on";
}

/** Berhenti berlangganan di browser dan di server. Kesalahan server diabaikan karena langganannya sudah mati. */
export async function disablePush() {
  const sub = await currentSubscription();
  localStorage.removeItem(SYNCED_KEY);
  if (!sub) return;
  await sub.unsubscribe();
  await api("deletePushSubscription", { body: { endpoint: sub.endpoint } }).catch(() => {});
}

/** Mengirim ulang langganan bila kota atau batas peringatan berubah. */
export async function syncPush(locationId: number) {
  const sub = await currentSubscription();
  if (sub) await send(sub, locationId);
}
