"use client";

import { ispuInfo, type Location, type PollutantKey } from "@atmoguard/shared";
import Link from "next/link";
import { useEffect } from "react";
import { AqiGauge } from "@/components/AqiGauge";
import { Card, Skeleton, StateMessage } from "@/components/ui";
import {
  ChevronRightIcon,
  DropletIcon,
  LeafIcon,
  MapPinIcon,
  MaskIcon,
  SunriseIcon,
  WindIcon,
} from "@/components/icons";
import { useActiveLocation, useUserCoords } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { aqiColor, aqiInfo } from "@/lib/aqi";
import { formatHour, formatRelative, greeting } from "@/lib/format";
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
  const history = useApi("aqiHistory", idParams && { ...idParams, query: { hours: 12 } });
  const rec = useApi("recommendation", locationId ? { params: { locationId } } : null);

  const reading = current.data?.reading;
  const chips = uniqueLocations([
    current.data?.location,
    ...(favorites.data?.favorites.map((f) => f.location) ?? []),
  ]);
  const maxHourly = Math.max(1, ...(history.data?.points.map((p) => p.aqi) ?? []));

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      {/* Sapaan + lokasi */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-outfit text-sm font-medium text-slate">{greeting()},</p>
          <h1 className="truncate font-outfit text-3xl font-black text-foreground">
            {user?.displayName}
          </h1>
        </div>
        {current.data && (
          <div className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/8 px-3 py-1.5 text-xs font-medium text-foreground">
            <MapPinIcon className="h-3.5 w-3.5 text-primary" />
            {current.data.location.name}
          </div>
        )}
      </div>

      {/* Pemilih lokasi: lokasi aktif + favorit */}
      {chips.length > 1 && (
        <div className="scrollbar-hide -mx-5 mt-4 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Pilih lokasi">
          {chips.map((l) => {
            const active = l.id === locationId;
            const fav = favorites.data?.favorites.find((f) => f.location.id === l.id);
            const chipAqi = active ? reading?.aqi : fav?.current?.aqi;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => setLocationId(l.id)}
                aria-pressed={active}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  active ? "text-foreground" : "border-white/12 text-slate"
                }`}
                style={
                  active && chipAqi !== undefined
                    ? { borderColor: aqiColor(chipAqi), backgroundColor: aqiInfo(chipAqi).tint }
                    : undefined
                }
              >
                {l.name}
              </button>
            );
          })}
        </div>
      )}

      {/* AQI utama */}
      <div className="mt-6 flex flex-col items-center" key={locationId ?? "none"}>
        {current.status === "error" || nearest.status === "error" ? (
          <div className="w-full">
            <StateMessage
              tone="error"
              title="Gagal memuat kualitas udara"
              description={errorMessage(current.error ?? nearest.error)}
              action={{ label: "Coba lagi", onClick: current.error ? current.reload : nearest.reload }}
            />
          </div>
        ) : !reading ? (
          <>
            <Skeleton className="h-50 w-50 rounded-full" />
            <Skeleton className="mt-4 h-10 w-64" />
          </>
        ) : (
          <>
            <div className="animate-fade-up">
              <AqiGauge aqi={reading.aqi} />
            </div>
            <p className="mt-4 max-w-xs text-center text-sm leading-relaxed text-slate">
              {rec.data?.activity ?? aqiInfo(reading.aqi).advice}
            </p>
            {reading.ispu !== null && (
              <p className="mt-2 text-xs text-slate">
                ISPU <span className="font-semibold text-foreground">{reading.ispu}</span> ·{" "}
                {ispuInfo(reading.ispu).label}
              </p>
            )}
            <div className="mt-3 flex items-center gap-1.5 text-xs text-slate">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  reading.stale ? "bg-aqi-moderate" : "bg-aqi-good animate-live-pulse"
                }`}
              />
              {reading.stale ? "Data lama" : "Langsung"} · Diperbarui {formatRelative(reading.observedAt)}
            </div>
          </>
        )}
      </div>

      <Link
        href="/rencana"
        className="mt-8 flex items-center gap-3 border-y border-white/10 px-1 py-4 transition-colors hover:bg-white/6 active:bg-white/10"
      >
        <span className="flex-1">
          <span className="block font-semibold text-foreground">Rencana hari ini</span>
          <span className="block text-sm text-slate">Lihat jam yang aman untuk beraktivitas</span>
        </span>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
      </Link>

      {/* Polutan */}
      {reading && (
        <div className="mt-8">
          <h2 className="mb-3 font-outfit text-lg font-bold text-foreground">Polutan</h2>
          <div className="scrollbar-hide -mx-5 flex gap-3 overflow-x-auto px-5 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
            {POLLUTANTS.map((p) => {
              const value = reading.pollutants[p.key];
              return (
                <div key={p.key} className="glass w-32 shrink-0 rounded-2xl p-4 sm:w-auto">
                  <p className="text-xs font-medium text-slate">{p.label}</p>
                  <p className="mt-1 font-outfit text-2xl font-black text-foreground">
                    {value === null ? "–" : Math.round(value)}
                    {value !== null && <span className="ml-1 text-xs font-medium text-slate">µg/m³</span>}
                  </p>
                  <p className="mt-1 text-[10px] text-slate">{p.sub}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Grafik per jam */}
      <Card className="mt-6">
        <h2 className="font-outfit text-lg font-bold text-foreground">AQI 12 Jam Terakhir</h2>
        {history.data ? (
          <div className="mt-5 flex h-32 items-end justify-between gap-1">
            {history.data.points.map((p) => (
              <div key={p.at} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="flex h-full w-full items-end justify-center">
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${(p.aqi / maxHourly) * 100}%`,
                      backgroundColor: aqiColor(p.aqi),
                      minWidth: "4px",
                    }}
                    title={`${formatHour(p.at)}: AQI ${p.aqi}`}
                  />
                </div>
                <span className="text-[9px] text-slate">{formatHour(p.at).slice(0, 2)}</span>
              </div>
            ))}
          </div>
        ) : history.status === "error" ? (
          <p className="mt-3 text-sm text-slate">Riwayat belum bisa dimuat.</p>
        ) : (
          <Skeleton className="mt-5 h-32" />
        )}
      </Card>

      {/* Rekomendasi */}
      {rec.data && (
        <div className="mt-6">
          <h2 className="mb-3 font-outfit text-lg font-bold text-foreground">Tips &amp; Pencegahan</h2>
          <div className="space-y-2.5 sm:grid sm:grid-cols-2 sm:gap-2.5 sm:space-y-0">
            {rec.data.mask && (
              <TipCard icon="mask" title="Masker" body={rec.data.mask} />
            )}
            {rec.data.tips.map((tip) => (
              <TipCard key={tip.title} icon={tip.icon} title={tip.title} body={tip.body} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TipCard({ icon, title, body }: { icon: keyof typeof TIP_ICON; title: string; body: string }) {
  const Icon = TIP_ICON[icon];
  return (
    <div className="glass flex items-start gap-3 rounded-2xl p-4">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ backgroundColor: "rgba(0, 230, 177, 0.12)" }}
      >
        <Icon className="h-5 w-5 text-aqi-good" />
      </span>
      <div>
        <p className="font-outfit text-sm font-semibold text-foreground">{title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-slate">{body}</p>
      </div>
    </div>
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
