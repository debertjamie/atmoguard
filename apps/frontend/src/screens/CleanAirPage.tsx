"use client";

import type { CleanAirPlace } from "@atmoguard/shared";
import Link from "next/link";
import { useMemo } from "react";
import { CleanAirMap } from "@/components/CleanAirMap";
import { ArrowLeftIcon, MapPinIcon } from "@/components/icons";
import { Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { useApi } from "@/lib/useApi";

export const TYPE_LABEL: Record<CleanAirPlace["type"], string> = {
  library: "Perpustakaan",
  clinic: "Puskesmas atau klinik",
  shelter: "Posko",
  mall: "Mal",
  public_building: "Gedung umum",
};

const SHOWN = 10;

function formatDistance(km: number) {
  return km < 0.95 ? `${Math.max(1, Math.round(km * 10)) * 100} m` : `${km.toLocaleString("id-ID", { maximumFractionDigits: 1 })} km`;
}

/** Tempat ber-AC atau berfilter udara terdekat, untuk berlindung saat udara buruk. */
export function CleanAirPage() {
  const { chosenId, coords } = useActiveLocation();
  // Kalau pengguna memilih kota lain, jarak dihitung dari pusat kota itu.
  const city = useApi("locationAqi", chosenId ? { params: { id: chosenId } } : null);
  const point = chosenId ? city.data?.location : coords;
  const places = useApi("listShelters", point ? { query: { lat: point.lat, lon: point.lon } } : null);

  const failed = [places, ...(chosenId ? [city] : [])].find((r) => r.status === "error");
  // Dibuat ulang hanya saat data berubah, supaya peta tidak digambar ulang setiap render.
  const list = useMemo(() => places.data?.shelters.slice(0, SHOWN), [places.data]);

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/beranda"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Beranda
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Tempat udara bersih</h1>
      <p className="mt-2 text-lg">
        Saat udara buruk, berlindunglah di tempat ber-AC dengan jendela tertutup. Cek jam bukanya sebelum berangkat.
      </p>

      {failed ? (
        <div className="mt-6">
          <StateMessage
            tone="error"
            title="Gagal memuat daftar tempat"
            description={errorMessage(failed.error)}
            action={{ label: "Coba lagi", onClick: failed.reload }}
          />
        </div>
      ) : !list ? (
        <Skeleton className="mt-6 h-80" />
      ) : list.length === 0 ? (
        <div className="mt-6">
          <StateMessage
            title="Belum ada tempat di sekitarmu"
            description="Sementara itu, tutup jendela dan pintu di rumah, lalu pakai masker kalau harus keluar."
          />
        </div>
      ) : (
        <>
        <div className="mt-6">{point && <CleanAirMap origin={point} places={list} />}</div>
        <ol className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15">
          {list.map((place, i) => (
            <li key={place.id} className="py-5">
              <div className="flex items-start justify-between gap-4">
                <h2 className="flex items-start gap-3 text-lg font-bold leading-snug">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-white"
                  >
                    {i + 1}
                  </span>
                  {place.name}
                </h2>
                <span className="shrink-0 text-lg font-bold">{formatDistance(place.distanceKm)}</span>
              </div>
              <p className="mt-1 text-slate">
                {TYPE_LABEL[place.type]}
                {place.hours ? `, buka ${place.hours}` : ""}
              </p>
              {place.activeDuringHaze && <p className="mt-1 font-semibold">Disiapkan untuk warga saat ada asap</p>}
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center gap-2 font-bold text-primary underline"
              >
                <MapPinIcon className="h-5 w-5" aria-hidden="true" />
                Petunjuk arah
              </a>
            </li>
          ))}
        </ol>
        </>
      )}
    </div>
  );
}
