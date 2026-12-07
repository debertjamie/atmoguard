"use client";

import type { Location } from "@atmoguard/shared";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useApi } from "./useApi";

/** Lokasi yang sedang dilihat, dipakai bersama oleh semua halaman. */
interface ActiveLocation {
  /** Pilihan pengguna, atau lokasi terdekat bila belum memilih. `null` selama lokasi terdekat dimuat. */
  locationId: number | null;
  /** Kota yang dipilih pengguna. `null` berarti mengikuti lokasinya. */
  chosenId: number | null;
  setLocationId: (id: number | null) => void;
  /** Lokasi terdekat dari pengguna (atau dari DEFAULT_COORDS). */
  here: ReturnType<typeof useApi<"currentAqi">>;
  /** Status pembacaan lokasi dari browser. Selain "found", `here` memakai DEFAULT_COORDS. */
  geo: "searching" | "found" | "off";
  /** Posisi pengguna, atau DEFAULT_COORDS bila belum terbaca. */
  coords: { lat: number; lon: number };
}

const KEY = "atmoguard.city";

/** Dipakai sambil menunggu izin lokasi, atau bila izinnya ditolak (Jakarta Barat). */
const DEFAULT_COORDS = { lat: -6.1674, lon: 106.7637 };

const ActiveLocationContext = createContext<ActiveLocation | null>(null);

export function ActiveLocationProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState(readSaved);
  const [coords, setCoords] = useState(DEFAULT_COORDS);
  const [geo, setGeo] = useState<ActiveLocation["geo"]>("searching");
  const here = useApi("currentAqi", { query: coords });

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGeo("off");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCoords({ lat: p.coords.latitude, lon: p.coords.longitude });
        setGeo("found");
      },
      () => setGeo("off"),
      { maximumAge: 10 * 60_000 },
    );
  }, []);

  function setLocationId(id: number | null) {
    setChosen(id);
    try {
      if (id === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, String(id));
    } catch {
      // Abaikan; pilihan tetap berlaku selama tab terbuka.
    }
  }

  return (
    <ActiveLocationContext.Provider
      value={{ locationId: chosen ?? here.data?.location.id ?? null, chosenId: chosen, setLocationId, here, geo, coords }}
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
