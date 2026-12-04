"use client";

import Link from "next/link";
import { useState } from "react";
import { LogoMark } from "@/components/Logo";
import { MegaMendung } from "@/components/MegaMendung";
import { aqiInfo } from "@/lib/aqi";

/** Pengunjung menggeser AQI dan langsung melihat langit, awan, dan sarannya berubah. */
export function LandingScreen({ onGetStarted }: { onGetStarted: () => void }) {
  const [aqi, setAqi] = useState(40);
  const info = aqiInfo(aqi);

  return (
    <div className="sky relative flex flex-1 flex-col overflow-hidden" data-category={info.category}>
      <div className="mx-auto w-full max-w-2xl px-5 pt-8 sm:px-6 xl:max-w-5xl xl:pr-112">
        <p className="flex items-center gap-2 text-xl font-bold">
          <LogoMark size={32} />
          AtmoGuard
        </p>
        <h1 className="mt-8 text-4xl font-bold leading-none sm:text-5xl">Bernapas lebih cerdas</h1>

        <label htmlFor="coba-aqi" className="mt-6 block text-lg">
          Geser untuk melihat arti angka kualitas udara
        </label>
        <input
          id="coba-aqi"
          type="range"
          min={0}
          max={300}
          value={aqi}
          onChange={(e) => setAqi(Number(e.target.value))}
          aria-valuetext={`AQI ${aqi}, ${info.label}. ${info.headline}`}
          className="sky-range mt-1 w-full focus-visible:outline-(--sky-ink)"
        />

        <p className="mt-4 flex items-end gap-3">
          <span className="text-8xl font-bold leading-[0.8] tracking-tighter tabular-nums">{aqi}</span>
          <span className="text-lg font-bold leading-tight">{info.label}</span>
        </p>
        {/* Tinggi tetap agar tombol tidak bergeser saat saran berganti */}
        <p className="mt-5 min-h-[2lh] text-2xl font-bold leading-tight text-balance">{info.headline}</p>

        <button
          type="button"
          onClick={onGetStarted}
          className="mt-5 min-h-12 w-full rounded-2xl bg-(--sky-ink) px-12 text-lg font-bold text-(--sky) hover:underline focus-visible:outline-(--sky-ink) sm:w-auto"
        >
          Mulai
        </button>
        <Link
          href="/tentang"
          className="mt-2 flex min-h-11 w-fit items-center text-lg font-bold underline focus-visible:outline-(--sky-ink)"
        >
          Tentang AtmoGuard
        </Link>
      </div>
      <MegaMendung aqi={aqi} />
    </div>
  );
}
