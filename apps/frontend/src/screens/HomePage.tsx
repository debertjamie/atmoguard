"use client";

import { ispuInfo, type AqiCategory, type Location, type PollutantKey } from "@atmoguard/shared";
import Link from "next/link";
import { useEffect } from "react";
import {
  ChevronRightIcon,
  DropletIcon,
  LeafIcon,
  MaskIcon,
  SunriseIcon,
  WindIcon,
} from "@/components/icons";
import { MegaMendung } from "@/components/MegaMendung";
import { Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation, useUserCoords } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { aqiColor, aqiInfo } from "@/lib/aqi";
import { formatCalendarDay, formatRelative, greeting, wibDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/useApi";

const TIP_ICON = {
  mask: MaskIcon,
  droplet: DropletIcon,
  leaf: LeafIcon,
  sunrise: SunriseIcon,
  wind: WindIcon,
} as const;

/** Semua konsentrasi dari API dalam µg/m³. */
const POLLUTANTS: { key: PollutantKey; label: string; sub: string }[] = [
  { key: "pm25", label: "PM2.5", sub: "Partikel halus" },
  { key: "pm10", label: "PM10", sub: "Partikel kasar" },
  { key: "o3", label: "O₃", sub: "Ozon permukaan" },
  { key: "no2", label: "NO₂", sub: "Nitrogen dioksida" },
  { key: "so2", label: "SO₂", sub: "Sulfur dioksida" },
  { key: "co", label: "CO", sub: "Karbon monoksida" },
];

const HEADLINE: Record<AqiCategory, string> = {
  good: "Buka jendela, udaranya lagi enak.",
  moderate: "Boleh keluar. Kalau gampang sesak, pelan-pelan saja.",
  sensitive: "Punya asma? Olahraga di dalam dulu.",
  unhealthy: "Tutup jendela, pakai masker kalau keluar.",
  hazardous: "Tetap di dalam rumah.",
};

export function HomePage() {
  const { user } = useSession();
  const { locationId, setLocationId } = useActiveLocation();

  // Tanpa lokasi aktif: cari lokasi terdekat dari koordinat pengguna.
  const coords = useUserCoords(locationId === null);
  const nearest = useApi("currentAqi", locationId === null && coords ? { query: coords } : null);
  useEffect(() => {
    if (locationId === null && nearest.status === "success") setLocationId(nearest.data.location.id);
  }, [locationId, nearest.status, nearest.data, setLocationId]);

  const favorites = useApi("listFavorites", {});
  const idParams = locationId ? { params: { id: locationId } } : null;
  const current = useApi("locationAqi", idParams);
  const history = useApi("aqiHistory", idParams && { ...idParams, query: { hours: 168 } });
  const rec = useApi("recommendation", locationId ? { params: { locationId } } : null);

  const reading = current.data?.reading;
  const info = reading && aqiInfo(reading.aqi);
  const locations = uniqueLocations([
    current.data?.location,
    ...(favorites.data?.favorites.map((f) => f.location) ?? []),
  ]);

  return (
    <>
      {/* Langit: warna dan besar awan mengikuti AQI */}
      <section className="sky relative overflow-hidden" data-category={info?.category}>
        {reading && <MegaMendung aqi={reading.aqi} />}
        <div className="relative mx-auto min-h-112 w-full max-w-5xl px-5 pb-42 pt-10 sm:px-6 lg:px-8">
          <h1 className="truncate text-lg font-medium">
            {greeting()}, {user?.displayName}
          </h1>

          {locations.length > 1 ? (
            <div
              className="scrollbar-hide -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 py-1"
              role="group"
              aria-label="Pilih lokasi"
            >
              {locations.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLocationId(l.id)}
                  aria-pressed={l.id === locationId}
                  className="min-h-11 shrink-0 cursor-pointer rounded-full border border-current px-4 text-base font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sky-ink) aria-pressed:border-(--sky-ink) aria-pressed:bg-(--sky-ink) aria-pressed:text-(--sky)"
                >
                  {l.name}
                </button>
              ))}
            </div>
          ) : (
            locations[0] && <p className="mt-1 text-lg font-bold">{locations[0].name}</p>
          )}

          {current.status === "error" || nearest.status === "error" ? (
            <div className="mt-6 max-w-md">
              <StateMessage
                tone="error"
                title="Gagal memuat kualitas udara"
                description={errorMessage(current.error ?? nearest.error)}
                action={{ label: "Coba lagi", onClick: current.error ? current.reload : nearest.reload }}
              />
            </div>
          ) : !reading || !info ? (
            <div className="mt-6" aria-busy="true">
              <Skeleton className="h-28 w-44" />
              <Skeleton className="mt-3 h-6 w-32" />
            </div>
          ) : (
            <div className="mt-5">
              <p className="flex items-end gap-2">
                <span className="text-9xl font-bold leading-[0.8] tracking-tighter">{reading.aqi}</span>
                <span className="text-base font-medium leading-none">US AQI</span>
              </p>
              <p className="mt-5 text-xl font-bold leading-tight">{info.label}</p>
              <p className="mt-1 text-base">
                {reading.ispu !== null && `ISPU ${reading.ispu} (${ispuInfo(reading.ispu).label}). `}
                {reading.stale && "Data lama. "}
                Diperbarui {formatRelative(reading.observedAt)}.
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-5xl gap-x-16 gap-y-10 px-5 py-8 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-12">
        <div>
          {info && (
            <>
              <h2 className="text-3xl font-bold leading-tight text-balance">{HEADLINE[info.category]}</h2>
              <p className="mt-3 text-lg leading-relaxed text-slate">{rec.data?.activity ?? info.advice}</p>
            </>
          )}
          <Link
            href="/rencana"
            className="mt-6 flex items-center gap-3 border-y border-white/15 py-4 transition-colors hover:bg-white/5 active:bg-white/10"
          >
            <span className="flex-1">
              <span className="block text-lg font-bold">Rencana hari ini</span>
              <span className="block text-base text-slate">Lihat jam yang aman untuk beraktivitas</span>
            </span>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
          </Link>
        </div>

        <section>
          <h2 className="text-xl font-bold">Tujuh hari terakhir</h2>
          <p className="text-base text-slate">AQI tertinggi setiap hari</p>
          {history.data ? (
            <WeekBars points={history.data.points} />
          ) : history.status === "error" ? (
            <div className="mt-4">
              <StateMessage
                title="Riwayat belum bisa dimuat"
                action={{ label: "Coba lagi", onClick: history.reload }}
              />
            </div>
          ) : (
            <Skeleton className="mt-4 h-44" />
          )}
        </section>

        {rec.data && (
          <section>
            <h2 className="text-xl font-bold">Yang bisa kamu lakukan</h2>
            <ul className="mt-2 divide-y divide-white/15">
              {rec.data.mask && <Tip icon="mask" title="Masker" body={rec.data.mask} />}
              {rec.data.tips.map((tip) => (
                <Tip key={tip.title} icon={tip.icon} title={tip.title} body={tip.body} />
              ))}
            </ul>
          </section>
        )}

        {reading && (
          <section>
            <h2 className="text-xl font-bold">Isi udara sekarang</h2>
            <dl className="mt-2 divide-y divide-white/15">
              {POLLUTANTS.map((p) => {
                const value = reading.pollutants[p.key];
                return (
                  <div key={p.key} className="flex items-baseline gap-3 py-3">
                    <dt className="flex-1">
                      <span className="font-bold">{p.label}</span>{" "}
                      <span className="text-slate">{p.sub}</span>
                    </dt>
                    <dd className="font-bold tabular-nums">
                      {value === null ? "Tidak ada data" : `${Math.round(value)} µg/m³`}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        )}
      </div>
    </>
  );
}

/** Satu batang per hari kalender WIB; hari tanpa data tetap punya tempat. */
function WeekBars({ points }: { points: { at: string; aqi: number }[] }) {
  const max = new Map<string, number>();
  for (const p of points) {
    const date = wibDate(Date.parse(p.at));
    max.set(date, Math.max(max.get(date) ?? 0, p.aqi));
  }
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = wibDate(Date.now() - (6 - i) * 86_400_000);
    return { date, aqi: max.get(date) };
  });
  const top = Math.max(100, ...days.map((d) => d.aqi ?? 0));

  return (
    <ol className="mt-4 grid grid-cols-7 gap-2 text-center">
      {days.map(({ date, aqi }, i) => (
        <li key={date} className="flex flex-col">
          <span className="flex h-36 flex-col justify-end">
            <span className="font-bold tabular-nums">{aqi ?? "–"}</span>
            {aqi !== undefined && (
              <span style={{ height: `${(aqi / top) * 80}%`, backgroundColor: aqiColor(aqi) }} />
            )}
          </span>
          <span className={`mt-1 text-sm ${i === 6 ? "font-bold" : "text-slate"}`}>
            {formatCalendarDay(date).day}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Tip({ icon, title, body }: { icon: keyof typeof TIP_ICON; title: string; body: string }) {
  const Icon = TIP_ICON[icon];
  return (
    <li className="flex gap-3 py-4">
      <Icon className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-bold">{title}</p>
        <p className="mt-0.5 leading-relaxed text-slate">{body}</p>
      </div>
    </li>
  );
}

function uniqueLocations(list: (Location | undefined)[]): Location[] {
  const seen = new Set<number>();
  return list.filter((l): l is Location => {
    if (!l || seen.has(l.id)) return false;
    seen.add(l.id);
    return true;
  });
}
