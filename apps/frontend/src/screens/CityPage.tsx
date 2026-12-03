"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AqiGauge } from "@/components/AqiGauge";
import { ArrowLeftIcon } from "@/components/icons";
import { AqiBadge, Button, Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";
import { aqiInfo } from "@/lib/aqi";
import { formatCalendarDay, formatRelative } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export function CityPage({ id }: { id: number }) {
  const router = useRouter();
  const { setLocationId } = useActiveLocation();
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
          <Skeleton className="mx-auto h-50 w-50 rounded-full" />
        </div>
      ) : (
        <>
          <h1 className="mt-2 font-outfit text-3xl font-black text-foreground">
            {current.data.location.name}
          </h1>
          <p className="text-sm text-slate">{current.data.location.province}</p>

          <div className="mt-6 flex flex-col items-center text-center">
            <AqiGauge aqi={current.data.reading.aqi} />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate">
              {aqiInfo(current.data.reading.aqi).advice}
            </p>
            <p className="mt-2 text-xs text-slate">
              {current.data.reading.stale && "Data lama · "}
              Diperbarui {formatRelative(current.data.reading.observedAt)}
            </p>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <FavoriteButton locationId={id} />
            <Button
              variant="secondary"
              onClick={() => {
                setLocationId(id);
                router.push("/beranda");
              }}
            >
              Pakai di Beranda
            </Button>
          </div>

          <h2 className="mb-2 mt-8 font-outfit text-lg font-bold text-foreground">Prakiraan AQI tertinggi</h2>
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
            <ul className="divide-y divide-white/10 border-y border-white/10">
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

function FavoriteButton({ locationId }: { locationId: number }) {
  const favorites = useApi("listFavorites", {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = favorites.data?.favorites.some((f) => f.location.id === locationId);

  async function toggle() {
    setSaving(true);
    setError(null);
    try {
      if (saved) await api("removeFavorite", { params: { locationId } });
      else await api("addFavorite", { body: { locationId } });
      favorites.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  if (favorites.status === "error") {
    return (
      <Button variant="secondary" onClick={favorites.reload}>
        Muat ulang favorit
      </Button>
    );
  }

  return (
    <div>
      <Button
        variant="secondary"
        fullWidth
        disabled={saving || favorites.status === "loading"}
        onClick={toggle}
      >
        {saved ? "Hapus dari favorit" : "Simpan ke favorit"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
