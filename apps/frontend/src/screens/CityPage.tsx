"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeftIcon } from "@/components/icons";
import { AqiBadge, Button, RefreshButton, Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";
import { aqiInfo } from "@/lib/aqi";
import { formatCalendarDay, formatRelative } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export function CityPage({ id }: { id: number }) {
  const current = useApi("locationAqi", { params: { id } });
  const forecast = useApi("forecast", { params: { locationId: id } });

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/kota"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Cari kota
      </Link>

      {current.status === "error" ? (
        <div className="mt-4">
          <StateMessage
            tone="error"
            title="Gagal memuat kualitas udara"
            description={errorMessage(current.error)}
            action={{ label: "Coba lagi", onClick: current.reload }}
          />
        </div>
      ) : !current.data ? (
        <div className="mt-4 space-y-6" aria-busy="true">
          <Skeleton className="h-14 w-48" />
          <Skeleton className="h-24 w-40" />
        </div>
      ) : (
        <>
          <h1 className="mt-2 text-3xl font-bold text-foreground">
            {current.data.location.name}
          </h1>
          <p className="text-sm text-slate">{current.data.location.province}</p>

          <p className="mt-6 flex items-end gap-3">
            <span className="text-8xl font-bold leading-[0.8] tracking-tighter">{current.data.reading.aqi}</span>
            <AqiBadge aqi={current.data.reading.aqi} />
          </p>
          <p className="mt-5 text-lg leading-relaxed">{aqiInfo(current.data.reading.aqi).advice}</p>
          <p className="mt-1 text-slate">
            {current.data.reading.stale && "Data lama. "}
            Diperbarui {formatRelative(current.data.reading.observedAt)}.{" "}
            <RefreshButton loading={current.status === "loading"} onClick={current.reload} />
          </p>

          <CityActions locationId={id} />

          <h2 className="mb-2 mt-8 text-lg font-bold text-foreground">Prakiraan AQI tertinggi</h2>
          {forecast.status === "error" ? (
            <StateMessage
              tone="error"
              title="Gagal memuat prakiraan"
              description={errorMessage(forecast.error)}
              action={{ label: "Coba lagi", onClick: forecast.reload }}
            />
          ) : !forecast.data ? (
            <Skeleton className="h-56" />
          ) : forecast.data.daily.length === 0 ? (
            <StateMessage title="Prakiraan belum tersedia" />
          ) : (
            <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
              {forecast.data.daily.map((d) => {
                const { day, date } = formatCalendarDay(d.date);
                return (
                  <li key={d.date} className="flex items-center justify-between px-1 py-3 text-sm">
                    <span className="text-foreground">
                      {day}, {date}
                    </span>
                    <AqiBadge aqi={d.aqiMax} showValue />
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Pilihan kota di Beranda berisi kota favorit, jadi "Pakai di Beranda" juga menyimpannya. */
function CityActions({ locationId }: { locationId: number }) {
  const router = useRouter();
  const { chosenId, setLocationId } = useActiveLocation();
  const favorites = useApi("listFavorites", {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || favorites.status === "loading";
  const saved = favorites.data?.favorites.some((f) => f.location.id === locationId);

  async function run(action: () => Promise<void>) {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggle() {
    if (saved) {
      await api("removeFavorite", { params: { locationId } });
      if (chosenId === locationId) setLocationId(null);
    } else {
      await api("addFavorite", { body: { locationId } });
    }
    favorites.reload();
  }

  async function showOnHome() {
    if (!saved) await api("addFavorite", { body: { locationId } });
    setLocationId(locationId);
    router.push("/beranda");
  }

  if (favorites.status === "error") {
    return (
      <Button variant="secondary" fullWidth className="mt-6" onClick={favorites.reload}>
        Muat ulang favorit
      </Button>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-3">
      <Button variant="secondary" disabled={busy} onClick={() => run(toggle)}>
        {saved ? "Hapus dari favorit" : "Simpan ke favorit"}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => run(showOnHome)}>
        Pakai di Beranda
      </Button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
