"use client";

import { AQI_CATEGORIES } from "@atmoguard/shared";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { api } from "./api";
import { aqiInfo } from "./aqi";
import { wibDate } from "./format";

export interface SavedAlert {
  id: string;
  title: string;
  body: string;
  aqi: number;
  at: string;
}

export const ALERTS_KEY = "atmoguard.alerts";
const CHANGED = "atmoguard:alerts";

function readRaw() {
  try {
    return localStorage.getItem(ALERTS_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function parse(raw: string): SavedAlert[] {
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Peringatan yang pernah muncul di perangkat ini, terbaru di atas. */
export function useAlerts() {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "[]");
  return useMemo(() => parse(raw), [raw]);
}

async function checkAir(locationId: number) {
  const profile = await api("getProfile");
  if (!profile.prefs.realtime) return;

  const { location, reading } = await api("locationAqi", { params: { id: locationId } });
  const info = aqiInfo(reading.aqi);
  if (reading.stale || AQI_CATEGORIES.indexOf(info.category) < AQI_CATEGORIES.indexOf(profile.threshold)) return;

  // Satu peringatan per kota dan kategori setiap hari, supaya tidak berulang tiap beberapa menit.
  const id = `${wibDate(Date.now())}-${location.id}-${info.category}`;
  const saved = parse(readRaw());
  if (saved.some((a) => a.id === id)) return;

  const alert: SavedAlert = {
    id,
    title: `Udara di ${location.name}: ${info.label}`,
    body: info.advice,
    aqi: reading.aqi,
    at: new Date().toISOString(),
  };
  localStorage.setItem(ALERTS_KEY, JSON.stringify([alert, ...saved].slice(0, 20)));
  window.dispatchEvent(new Event(CHANGED));

  if ("Notification" in window && Notification.permission === "granted") {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(alert.title, { body: `AQI ${alert.aqi}. ${alert.body}`, tag: id });
  }
}

/**
 * Mengecek udara secara berkala selama aplikasi terbuka.
 * Saat aplikasi ditutup, peringatan datang lewat Web Push (apps/backend/src/services/pushService.ts)
 * dengan `tag` yang sama, jadi notifikasinya tidak dobel.
 */
export function useAirAlerts(locationId: number | null) {
  useEffect(() => {
    if (locationId === null) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function run(seconds: number) {
      await checkAir(locationId!).catch(() => {}); // Gagal sekali tidak masalah, dicoba lagi nanti.
      if (!stopped) timer = setTimeout(run, seconds * 1000, seconds);
    }
    api("realtimeNegotiate")
      .then((r) => r.pollIntervalSeconds, () => 300)
      .then((seconds) => {
        if (!stopped) void run(seconds);
      });
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [locationId]);
}
