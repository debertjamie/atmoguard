"use client";

import { ispuInfo, type PollutantKey } from "@atmoguard/shared";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { useActiveLocation } from "@/lib/activeLocation";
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

export function HomePage() {
  const { user } = useSession();
  const { locationId, chosenId, setLocationId, here, geo } = useActiveLocation();

  const favorites = useApi("listFavorites", {});
  const idParams = locationId ? { params: { id: locationId } } : null;
  const current = useApi("locationAqi", idParams);
  const history = useApi("aqiHistory", idParams && { ...idParams, query: { hours: 168 } });
  const rec = useApi("recommendation", locationId ? { params: { locationId } } : null);

  const failed = current.status === "error" ? current : locationId === null && here.status === "error" ? here : null;
  const reading = current.data?.reading;
  const info = reading && aqiInfo(reading.aqi);

  return (
    <>
      {/* Langit setinggi layar: warna dan besar awan mengikuti AQI */}
      <section className="sky relative flex min-h-dvh flex-col overflow-hidden pb-24 lg:pb-0" data-category={info?.category}>
        <div className="mx-auto w-full max-w-2xl px-5 pt-8 sm:px-6 lg:px-8 xl:max-w-5xl xl:pr-112">
          <h1 className="truncate text-lg font-medium">
            {greeting()}, {user?.displayName}
          </h1>

          <div
            className="scrollbar-hide -mx-5 mt-3 flex min-h-13 gap-2 overflow-x-auto px-5 py-1"
            role="group"
            aria-label="Pilih lokasi"
          >
            <CityButton selected={chosenId === null} onClick={() => setLocationId(null)}>
              Lokasi saya
            </CityButton>
            {favorites.data?.favorites.map(({ location: l }) => (
              <CityButton key={l.id} selected={chosenId === l.id} onClick={() => setLocationId(l.id)}>
                {l.name}
              </CityButton>
            ))}
          </div>
          {chosenId === null && geo !== "found" && (
            <p className="mt-2 text-base" role="status">
              {geo === "searching"
                ? "Izinkan akses lokasi untuk melihat udara di sekitarmu."
                : "Lokasimu belum bisa dibaca, jadi yang tampil Jakarta Barat. Izinkan akses lokasi di browser."}
            </p>
          )}

          {failed ? (
            <div className="mt-6 text-foreground">
              <StateMessage
                tone="error"
                title="Gagal memuat kualitas udara"
                description={errorMessage(failed.error)}
                action={{ label: "Coba lagi", onClick: failed.reload }}
              />
            </div>
          ) : !reading || !info ? (
            <div className="mt-5" aria-busy="true">
              <Skeleton className="h-28 w-44" />
              <Skeleton className="mt-4 h-6 w-32" />
              <SlowNotice />
            </div>
          ) : (
            <div className="mt-5">
              <p className="flex items-end gap-2">
                <span className="text-9xl font-bold leading-[0.8] tracking-tighter">{reading.aqi}</span>
                <span className="text-base font-medium leading-none">US AQI</span>
              </p>
              <p className="mt-4 text-lg font-bold leading-tight">
                {info.label} di {current.data?.location.name}
              </p>
              <p className="text-base">
                {reading.ispu !== null && `ISPU ${reading.ispu} (${ispuInfo(reading.ispu).label}). `}
                {reading.stale && "Data lama. "}
                Diperbarui {formatRelative(reading.observedAt)}.
              </p>
              <h2 className="mt-6 text-3xl font-bold leading-tight text-balance">{info.headline}</h2>
              <p className="mt-2 text-lg leading-snug">{rec.data?.activity ?? info.advice}</p>
              <a href="#detail" className="mt-1 inline-flex min-h-11 items-center text-lg font-bold underline">
                Lihat selengkapnya
              </a>
            </div>
          )}
        </div>
        {reading && <MegaMendung aqi={reading.aqi} />}
      </section>

      <div id="detail" className="mx-auto w-full max-w-2xl xl:max-w-5xl space-y-10 px-5 py-10 sm:px-6 lg:px-8">
        <nav aria-label="Harianmu" className="divide-y divide-foreground/15 border-y border-foreground/15">
          <DailyLink href="/rencana" title="Rencana hari ini" body="Lihat jam yang aman untuk beraktivitas" />
          <DailyLink href="/asap" title="Peta asap" body="Cek apakah asap kebakaran menuju kotamu" />
          <DailyLink href="/gejala" title="Catat gejala" body="Apa yang kamu rasakan hari ini?" />
          <DailyLink href="/lapor-asap" title="Lapor asap" body="Ada asap di sekitarmu? Beri tahu warga lain" />
          <DailyLink href="/udara-bersih" title="Tempat udara bersih" body="Tempat ber-AC terdekat saat udara buruk" />
        </nav>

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
            <ul className="mt-2 divide-y divide-foreground/15">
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
            <dl className="mt-2 divide-y divide-foreground/15">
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

/** Muncul kalau data belum datang setelah lima detik. */
function SlowNotice() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p role="status" className="mt-4 text-lg">
      {slow && "Server sedang lambat. Mohon tunggu sebentar."}
    </p>
  );
}

/** Satu batang per hari kalender WIB; hari tanpa data tetap punya tempat. */
export function WeekBars({ points }: { points: { at: string; aqi: number }[] }) {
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
              <span className="print:[print-color-adjust:exact]" style={{ height: `${(aqi / top) * 80}%`, backgroundColor: aqiColor(aqi) }} />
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

function CityButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  // Hanya saat pertama tampil, supaya daftar tidak bergeser ketika kotanya diklik.
  useEffect(() => {
    const el = ref.current;
    const list = el?.parentElement;
    if (selected && el && list) list.scrollLeft = el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2;
  }, []);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="min-h-11 shrink-0 rounded-full border border-current px-4 text-base font-medium hover:underline focus-visible:outline-(--sky-ink) aria-pressed:border-(--sky-ink) aria-pressed:bg-(--sky-ink) aria-pressed:text-(--sky)"
    >
      {children}
    </button>
  );
}

function DailyLink({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 py-4 transition-colors hover:bg-foreground/5 active:bg-foreground/10"
    >
      <span className="flex-1">
        <span className="block text-lg font-bold">{title}</span>
        <span className="block text-base text-slate">{body}</span>
      </span>
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
    </Link>
  );
}
