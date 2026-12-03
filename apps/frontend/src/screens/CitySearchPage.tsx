"use client";

import type { Location } from "@atmoguard/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRightIcon } from "@/components/icons";
import { AqiBadge, Field, Skeleton, StateMessage } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useApi } from "@/lib/useApi";

export function CitySearchPage() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // Tunggu pengguna berhenti mengetik agar tidak memanggil API di setiap huruf.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const searching = q.length >= 2;
  const search = useApi("searchLocations", searching ? { query: { q } } : null);
  const favorites = useApi("listFavorites", {});

  const request = searching ? search : favorites;
  const rows: { location: Location; aqi?: number }[] | undefined = searching
    ? search.data?.results.map((location) => ({ location }))
    : favorites.data?.favorites.map((f) => ({ location: f.location, aqi: f.current?.aqi }));

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      <h1 className="mb-5 font-outfit text-2xl font-black text-foreground">Cari Kota</h1>
      <Field
        label="Nama kota atau provinsi"
        hint="Ketik minimal 2 huruf"
        type="search"
        autoComplete="off"
        maxLength={64}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      <h2 className="mb-2 mt-7 font-outfit text-lg font-bold text-foreground">
        {searching ? "Hasil pencarian" : "Lokasi favorit"}
      </h2>
      {request.status === "error" ? (
        <StateMessage
          tone="error"
          title={searching ? "Gagal mencari kota" : "Gagal memuat lokasi favorit"}
          description={errorMessage(request.error)}
          action={{ label: "Coba lagi", onClick: request.reload }}
        />
      ) : !rows ? (
        <Skeleton className="h-32" />
      ) : rows.length > 0 ? (
        <ul className="divide-y divide-white/10 border-y border-white/10">
          {rows.map(({ location, aqi }) => (
            <li key={location.id}>
              <Link
                href={`/kota/${location.id}`}
                className="flex items-center gap-3 px-1 py-3.5 transition-colors hover:bg-white/6 active:bg-white/10"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-foreground">{location.name}</span>
                  <span className="block text-sm text-slate">{location.province}</span>
                </span>
                {aqi !== undefined && <AqiBadge aqi={aqi} showValue />}
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : searching ? (
        request.status === "success" && (
          <StateMessage title={`"${q}" tidak ditemukan`} description="Periksa ejaannya atau coba nama provinsi." />
        )
      ) : (
        <StateMessage
          title="Belum ada lokasi favorit"
          description="Cari kota, lalu simpan dari halaman kotanya."
        />
      )}
    </div>
  );
}
