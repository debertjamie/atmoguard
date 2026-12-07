"use client";

import type { CleanAirPlace } from "@atmoguard/shared";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

interface Props {
  /** Titik asal jarak: lokasi pengguna atau pusat kota yang dipilih. */
  origin: { lat: number; lon: number };
  /** Urutan sama dengan daftar di bawah peta, supaya nomor penanda cocok. */
  places: CleanAirPlace[];
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Peta tempat udara bersih. Nomor penanda sama dengan nomor di daftar, jadi daftar tetap
 * menjadi cara utama (dan satu-satunya bagi pembaca layar) untuk membaca isinya.
 */
export function CleanAirMap({ origin, places }: Props) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    // Leaflet membaca window saat dimuat, jadi hanya diimpor di browser.
    import("leaflet").then((L) => {
      if (cancelled || !container.current) return;
      map = L.map(container.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      L.circleMarker([origin.lat, origin.lon], {
        radius: 9,
        color: "#ffffff",
        weight: 3,
        fillColor: "#12233f",
        fillOpacity: 1,
      })
        .bindTooltip("Kamu di sini")
        .addTo(map);

      places.forEach((place, i) => {
        const icon = L.divIcon({
          className: "",
          html: `<span class="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-primary text-base font-bold text-white shadow">${i + 1}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });
        const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}`;
        L.marker([place.lat, place.lon], { icon, title: `${i + 1}. ${place.name}` })
          .bindPopup(
            `<p class="text-base font-bold">${i + 1}. ${escapeHtml(place.name)}</p>` +
              `<a href="${directions}" target="_blank" rel="noopener noreferrer" class="font-bold">Petunjuk arah</a>`,
          )
          .addTo(map!);
      });

      const points: [number, number][] = [[origin.lat, origin.lon], ...places.map((p): [number, number] => [p.lat, p.lon])];
      map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 15 });
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [origin.lat, origin.lon, places]);

  return (
    <div
      ref={container}
      role="region"
      aria-label="Peta tempat udara bersih. Daftar yang sama ada di bawah peta."
      className="relative z-0 h-80 w-full overflow-hidden border border-foreground/15"
    />
  );
}
