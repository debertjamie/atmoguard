"use client";

import Link from "next/link";
import { useState } from "react";
import { AqiBadge, Card, Skeleton, StateMessage } from "@/components/ui";
import { AlertTriangleIcon } from "@/components/icons";
import { useActiveLocation } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { aqiColor, aqiInfo } from "@/lib/aqi";
import { formatCalendarDay } from "@/lib/format";
import { useApi } from "@/lib/useApi";

export function ForecastPage() {
  const { locationId } = useActiveLocation();
  const forecast = useApi("forecast", locationId ? { params: { locationId } } : null);
  const location = useApi("locationAqi", locationId ? { params: { id: locationId } } : null);
  const [selected, setSelected] = useState<string | null>(null);

  const days = forecast.data?.daily ?? [];
  const active = days.find((d) => d.date === selected) ?? days[0];
  const worst = days.reduce<(typeof days)[number] | undefined>(
    (w, d) => (!w || d.aqiMax > w.aqiMax ? d : w),
    undefined,
  );
  const maxAqi = Math.max(150, ...days.map((d) => d.aqiMax));

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      <h1 className="font-outfit text-2xl font-black text-foreground">Prakiraan 7 Hari</h1>
      <p className="mt-0.5 text-sm text-slate">
        {location.data ? `${location.data.location.name} · ` : ""}
        Rencanakan aktivitas dengan prakiraan kualitas udara
      </p>

      {locationId === null ? (
        <div className="mt-6">
          <StateMessage
            title="Belum ada lokasi"
            description="Buka Beranda dulu untuk menentukan lokasimu."
          />
          <Link href="/beranda" className="mt-3 block text-center text-sm font-semibold text-primary">
            Ke Beranda →
          </Link>
        </div>
      ) : forecast.status === "error" ? (
        <div className="mt-6">
          <StateMessage
            tone="error"
            title="Gagal memuat prakiraan"
            description={errorMessage(forecast.error)}
            action={{ label: "Coba lagi", onClick: forecast.reload }}
          />
        </div>
      ) : !active || !worst ? (
        <div className="mt-5 space-y-4" aria-busy="true">
          <Skeleton className="h-20" />
          <Skeleton className="h-32" />
          <Skeleton className="h-56" />
        </div>
      ) : (
        <>
          {/* Peringatan hari terburuk (hanya jika di atas Sedang) */}
          {worst.aqiMax > 100 && (
            <div
              className="glass mt-5 flex items-start gap-3 rounded-2xl p-4"
              style={{ borderLeftWidth: "3px", borderLeftColor: aqiColor(worst.aqiMax) }}
            >
              <AlertTriangleIcon
                className="mt-0.5 h-5 w-5 shrink-0"
                style={{ color: aqiColor(worst.aqiMax) }}
              />
              <div>
                <p className="font-outfit text-sm font-semibold text-foreground">
                  Kualitas Udara Diperkirakan Buruk
                </p>
                <p className="mt-0.5 text-sm leading-relaxed text-slate">
                  AQI diperkirakan mencapai {worst.aqiMax} ({aqiInfo(worst.aqiMax).label}) pada{" "}
                  {formatCalendarDay(worst.date).day}, {formatCalendarDay(worst.date).date}.
                  Pertimbangkan untuk membatasi aktivitas di luar.
                </p>
              </div>
            </div>
          )}

          {/* Detail hari terpilih */}
          <Card className="mt-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate">
                  {formatCalendarDay(active.date).day}, {formatCalendarDay(active.date).date} · AQI
                  maksimum
                </p>
                <p className="font-outfit text-4xl font-black text-foreground">{active.aqiMax}</p>
              </div>
              <AqiBadge aqi={active.aqiMax} />
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate">{aqiInfo(active.aqiMax).advice}</p>
          </Card>

          {/* Batang per hari */}
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between text-xs text-slate">
              <span>0 Baik</span>
              <span>{maxAqi}</span>
            </div>
            <div className="space-y-2">
              {days.map((d) => {
                const isActive = d.date === active.date;
                const { day, date } = formatCalendarDay(d.date);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => setSelected(d.date)}
                    aria-pressed={isActive}
                    aria-label={`${day}, ${date}: AQI maksimum ${d.aqiMax}, ${aqiInfo(d.aqiMax).label}`}
                    className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors ${
                      isActive ? "bg-white/7" : ""
                    }`}
                  >
                    <span className="w-10 shrink-0 text-sm font-semibold text-foreground">{day}</span>
                    <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-white/8">
                      <span
                        className="absolute left-0 top-0 h-full rounded-full transition-all"
                        style={{
                          width: `${(d.aqiMax / maxAqi) * 100}%`,
                          backgroundColor: aqiColor(d.aqiMax),
                        }}
                      />
                    </div>
                    <span
                      className="w-9 shrink-0 text-right text-sm font-bold"
                      style={{ color: aqiColor(d.aqiMax) }}
                    >
                      {d.aqiMax}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legenda */}
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-aqi-good" /> Baik
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-aqi-moderate" /> Sedang
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-aqi-sensitive" /> Sensitif ke atas
            </span>
          </div>
          <p className="mt-4 text-[11px] text-slate">Model: {forecast.data?.modelVersion}</p>
        </>
      )}
    </div>
  );
}
