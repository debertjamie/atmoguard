"use client";

import type { Location } from "@atmoguard/shared";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useApi } from "./useApi";

/** Lokasi yang sedang dilihat, dipakai bersama oleh semua halaman. */
interface ActiveLocation {
  /** Pilihan pengguna, atau lokasi terdekat bila belum memilih. `null` selama lokasi terdekat dimuat. */
  locationId: number | null;
  setLocationId: (id: number) => void;
  /** Lokasi terdekat dari pengguna (atau dari DEFAULT_COORDS). */
  here: ReturnType<typeof useApi<"currentAqi">>;
  /** Masih menunggu izin atau hasil lokasi dari browser. */
  locating: boolean;
  /** Kota yang pernah dibuka di Beranda selama aplikasi terbuka, supaya tidak hilang dari pilihan. */
  visited: Location[];
  visit: (location: Location) => void;
}

const KEY = "atmoguard.activeLocation";

/** Dipakai sambil menunggu izin lokasi, atau bila izinnya ditolak (Jakarta Barat). */
const DEFAULT_COORDS = { lat: -6.1674, lon: 106.7637 };

const ActiveLocationContext = createContext<ActiveLocation | null>(null);

export function ActiveLocationProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState(readSaved);
  const [coords, setCoords] = useState(DEFAULT_COORDS);
  const [locating, setLocating] = useState(true);
  const [visited, setVisited] = useState<Location[]>([]);
  const visit = useCallback((l: Location) => setVisited((prev) => uniqueLocations([...prev, l])), []);
  const here = useApi("currentAqi", { query: coords });

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setLocating(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCoords({ lat: p.coords.latitude, lon: p.coords.longitude });
        setLocating(false);
      },
      () => setLocating(false),
      { timeout: 8000, maximumAge: 10 * 60_000 },
    );
  }, []);

  function setLocationId(id: number) {
    setChosen(id);
    try {
      localStorage.setItem(KEY, String(id));
    } catch {
      // Abaikan; pilihan tetap berlaku selama tab terbuka.
    }
  }

  return (
    <ActiveLocationContext.Provider
      value={{ locationId: chosen ?? here.data?.location.id ?? null, setLocationId, here, locating, visited, visit }}
    >
      {children}
    </ActiveLocationContext.Provider>
  );
}

function readSaved(): number | null {
  try {
    return Number(localStorage.getItem(KEY)) || null;
  } catch {
    return null; // Penyimpanan tidak tersedia; mulai dari lokasi terdekat.
  }
}

export function useActiveLocation(): ActiveLocation {
  const ctx = useContext(ActiveLocationContext);
  if (!ctx) throw new Error("useActiveLocation harus dipakai di dalam ActiveLocationProvider");
  return ctx;
}

/** Membuang lokasi kosong dan ganda tanpa mengubah urutan. */
export function uniqueLocations(list: (Location | undefined)[]): Location[] {
  const seen = new Set<number>();
  return list.filter((l): l is Location => {
    if (!l || seen.has(l.id)) return false;
    seen.add(l.id);
    return true;
  });
}
