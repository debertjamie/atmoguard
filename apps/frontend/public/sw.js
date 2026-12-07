// Menyimpan halaman dan data terakhir supaya aplikasi tetap bisa dibuka tanpa internet.
// shortcut: file lama dari rilis sebelumnya tidak dihapus, naikkan nomor versi untuk membersihkannya.
const APP = "atmoguard-app-v1";
const DATA = "atmoguard-data"; // Nama ini juga dipakai di lib/session.tsx saat pengguna keluar.
const PAGES = ["/beranda", "/kota", "/peringatan", "/prakiraan", "/profil", "/rencana", "/asap", "/udara-bersih", "/lapor-asap"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP);
      const assets = new Set();
      for (const page of PAGES) {
        const res = await fetch(page);
        if (!res.ok) continue;
        await cache.put(page, res.clone());
        for (const [file] of (await res.text()).matchAll(/static\/[\w./~-]+\.(?:js|css|woff2)/g)) {
          assets.add(`/_next/${file}`);
        }
      }
      await cache.addAll(assets);
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== APP && name !== DATA) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

/** Ambil dari internet dulu. Kalau gagal, pakai salinan terakhir. */
async function networkFirst(request, cacheName, key) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok && !res.redirected) await cache.put(key, res.clone());
    return res;
  } catch (error) {
    const saved = await cache.match(key, { ignoreVary: true });
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === location.origin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP);
        const saved = await cache.match(request, { ignoreVary: true });
        if (saved) return saved;
        const res = await fetch(request);
        if (res.ok) await cache.put(request, res.clone());
        return res;
      })(),
    );
  } else if (request.mode === "navigate" && url.origin === location.origin) {
    event.respondWith(networkFirst(request, APP, url.pathname));
  } else if (url.pathname.startsWith("/api/v1/")) {
    // Gejala, batas pribadi, dan laporan tidak disimpan. Profil disimpan dan dihapus saat pengguna keluar.
    if (/\/me\/(?!profile|favorites)/.test(url.pathname)) return;
    // Koordinat berubah sedikit setiap kali dibaca, jadi lokasi terdekat disimpan tanpa koordinat.
    const key = url.pathname.endsWith("/aqi/current") ? url.origin + url.pathname : request.url;
    event.respondWith(networkFirst(request, DATA, key));
  }
});

// Web Push dari backend (apps/backend/src/services/pushService.ts), tetap muncul saat aplikasi tertutup.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "AtmoGuard", {
      body: data.body,
      // Tag sama dengan peringatan di aplikasi, jadi notifikasi yang sama tidak muncul dua kali.
      tag: data.tag,
      data: { url: data.url || "/peringatan" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/peringatan";
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url);
    })(),
  );
});
