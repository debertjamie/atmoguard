"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Lokasi yang sedang dilihat (dipakai bersama oleh Beranda, Prakiraan, Profil).
 * `null` = belum dipilih; Beranda akan memakai lokasi terdekat dari koordinat pengguna.
 */
interface ActiveLocation {
  locationId: number | null;
  setLocationId: (id: number) => void;
}

const KEY = "atmoguard.activeLocation";

/** Dipakai bila izin lokasi ditolak atau tidak tersedia (Jakarta Barat). */
export const DEFAULT_COORDS = { lat: -6.1674, lon: 106.7637 };

/**
 * Koordinat pengguna untuk mencari lokasi terdekat. Hanya diminta bila `enabled`
 * (belum ada lokasi aktif), dengan fallback ke DEFAULT_COORDS.
 */
export function useUserCoords(enabled: boolean) {
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);

  useEffect(() => {
    if (!enabled || coords) return;
    if (!("geolocation" in navigator)) {
      setCoords(DEFAULT_COORDS);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => setCoords({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => setCoords(DEFAULT_COORDS),
      { timeout: 8000, maximumAge: 10 * 60_000 },
    );
  }, [enabled, coords]);

  return coords;
}
const ActiveLocationContext = createContext<ActiveLocation | null>(null);

export function ActiveLocationProvider({ children }: { children: ReactNode }) {
  const [locationId, setState] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(KEY));
      if (saved > 0) setState(saved);
    } catch {
      // Penyimpanan tidak tersedia; mulai dari lokasi terdekat.
    }
  }, []);

  function setLocationId(id: number) {
    setState(id);
    try {
      localStorage.setItem(KEY, String(id));
    } catch {
      // Abaikan; pilihan tetap berlaku selama tab terbuka.
    }
  }

  return (
    <ActiveLocationContext.Provider value={{ locationId, setLocationId }}>
      {children}
    </ActiveLocationContext.Provider>
  );
}

export function useActiveLocation(): ActiveLocation {
  const ctx = useContext(ActiveLocationContext);
  if (!ctx) throw new Error("useActiveLocation harus dipakai di dalam ActiveLocationProvider");
  return ctx;
}
