"use client";

import type { ActivityWindow } from "@atmoguard/shared";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { Pill, Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { aqiCategoryInfo } from "@/lib/aqi";
import { formatHour, wibDate } from "@/lib/format";
import { useApi } from "@/lib/useApi";

const STATUS = {
  safe: { label: "Aman", info: aqiCategoryInfo("good") },
  caution: { label: "Hati-hati", info: aqiCategoryInfo("moderate") },
  avoid: { label: "Hindari", info: aqiCategoryInfo("unhealthy") },
} as const;

/** "lari_pagi" menjadi "Lari pagi" */
function activityName(activity: string) {
  const text = activity.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function PlanPage() {
  const { locationId, here } = useActiveLocation();
  const plan = useApi("plan", locationId ? { params: { locationId } } : null);
  const location = useApi("locationAqi", locationId ? { params: { id: locationId } } : null);

  // Rencana tanggal lain tidak boleh tampil sebagai "aman" untuk hari ini.
  const windows = plan.data?.date === wibDate(Date.now()) ? plan.data.windows : [];

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/beranda"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Beranda
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-foreground">Rencana Hari Ini</h1>
      <p className="mb-6 mt-0.5 text-sm text-slate">
        {location.data ? `${location.data.location.name} · ` : ""}Waktu dalam WIB
      </p>

      {locationId === null && here.status === "error" ? (
        <StateMessage
          tone="error"
          title="Gagal memuat lokasi"
          description={errorMessage(here.error)}
          action={{ label: "Coba lagi", onClick: here.reload }}
        />
      ) : plan.status === "error" ? (
        <StateMessage
          tone="error"
          title="Gagal memuat rencana"
          description={errorMessage(plan.error)}
          action={{ label: "Coba lagi", onClick: plan.reload }}
        />
      ) : !plan.data ? (
        <Skeleton className="h-64" />
      ) : windows.length === 0 ? (
        <StateMessage
          title="Rencana hari ini belum tersedia"
          description="Cek AQI saat ini di Beranda sebelum beraktivitas di luar."
        />
      ) : (
        <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
          {windows.map((w) => (
            <WindowRow key={`${w.activity}-${w.startAt}`} window={w} />
          ))}
        </ul>
      )}
    </div>
  );
}

function WindowRow({ window: w }: { window: ActivityWindow }) {
  const { label, info } = STATUS[w.status];
  const past = Date.parse(w.endAt) < Date.now();
  return (
    <li className="py-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold text-foreground">{activityName(w.activity)}</h2>
        {past ? (
          <span className="text-sm text-slate">Sudah lewat</span>
        ) : (
          <Pill color={info.onColor} background={info.color}>
            {label}
          </Pill>
        )}
      </div>
      <p className="mt-1 text-2xl font-bold text-foreground">
        {formatHour(w.startAt)}–{formatHour(w.endAt)}
      </p>
      {!past && <p className="mt-1 text-sm leading-relaxed text-slate">{w.advice}</p>}
    </li>
  );
}
