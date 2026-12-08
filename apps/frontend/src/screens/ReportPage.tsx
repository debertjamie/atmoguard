"use client";

import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { Button, Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { aqiInfo } from "@/lib/aqi";
import { HEALTH_CONDITIONS } from "@/lib/data";
import { formatCalendarDay, formatWeekday, wibDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/useApi";
import { WeekBars } from "./HomePage";

/** Laporan satu halaman untuk dibawa ke dokter. PDF dibuat lewat fitur cetak browser. */
export function ReportPage() {
  const { locationId, here } = useActiveLocation();
  const { user } = useSession();
  const idParams = locationId ? { params: { id: locationId } } : null;
  const location = useApi("locationAqi", idParams);
  const history = useApi("aqiHistory", idParams && { ...idParams, query: { hours: 168 } });
  const profile = useApi("getProfile", {});
  const report = useApi("weeklyReport", locationId ? { query: { locationId } } : null);

  const failed = [location, history, profile, report, ...(locationId ? [] : [here])].find((r) => r.status === "error");

  // Angka laporan dari backend. Riwayat per jam hanya untuk grafik batang.
  const start = report.data?.from ?? "";
  const points = history.data?.points.filter((p) => wibDate(Date.parse(p.at)) >= start) ?? [];
  const average = report.data?.averageAqi ?? null;
  const worst = report.data?.worstDay ?? null;

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8 print:px-0 print:pb-0 print:pt-8">
      <Link
        href="/profil"
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-slate hover:text-foreground print:hidden"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Profil
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Laporan Mingguan</h1>

      {failed ? (
        <div className="mt-6">
          <StateMessage
            tone="error"
            title="Gagal memuat laporan"
            description={errorMessage(failed.error)}
            action={{ label: "Coba lagi", onClick: failed.reload }}
          />
        </div>
      ) : !location.data || !history.data || !profile.data || !report.data ? (
        <Skeleton className="mt-6 h-96" />
      ) : average === null || !worst ? (
        <div className="mt-6">
          <StateMessage
            title="Laporan belum tersedia"
            description={`Belum ada data udara ${location.data.location.name} dalam tujuh hari terakhir.`}
          />
        </div>
      ) : (
        <>
          <p className="mt-1 text-lg text-slate">
            {formatCalendarDay(report.data.from).date} sampai {formatCalendarDay(report.data.to).date}{" "}
            {report.data.to.slice(0, 4)}
          </p>

          <p className="mt-8 flex items-end gap-2">
            <span className="text-9xl font-bold leading-[0.8] tracking-tighter">{average}</span>
            <span className="text-xl font-medium leading-none">US AQI</span>
          </p>
          <p className="mt-4 text-xl font-bold">
            Rata-rata udara di {location.data.location.name}: {aqiInfo(average).label}
          </p>

          <section className="mt-8">
            <h2 className="text-2xl font-bold">AQI tertinggi setiap hari</h2>
            <WeekBars points={points} />
          </section>

          <dl className="mt-8 divide-y divide-foreground/15 border-y border-foreground/15 text-lg">
            {/* Nama dari akun Clerk. Profil di server bisa masih berisi nama sementara. */}
            <Row label="Nama" value={user?.displayName || profile.data.displayName} />
            <Row
              label="Kondisi kesehatan"
              value={profile.data.conditions
                .map((c) => HEALTH_CONDITIONS.find((h) => h.id === c)?.label ?? c)
                .join(", ")}
            />
            <Row
              label="Hari terburuk"
              value={`${formatWeekday(`${worst.date}T12:00:00+07:00`)}, AQI ${worst.aqi} (${aqiInfo(worst.aqi).label})`}
            />
            <Row label="Catatan gejala" value={`${report.data.checkinCount} kali`} />
          </dl>
          <p className="mt-4 text-slate">{report.data.disclaimer}</p>

          <Button fullWidth className="mt-8 print:hidden" onClick={() => window.print()}>
            Cetak atau simpan PDF
          </Button>
        </>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-6 py-3.5">
      <dt className="shrink-0 text-slate">{label}</dt>
      <dd className="text-right font-bold">{value}</dd>
    </div>
  );
}
