"use client";

import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { MegaMendung } from "@/components/MegaMendung";
import { Skeleton, StateMessage } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { aqiInfo } from "@/lib/aqi";
import { wibDate } from "@/lib/format";
import { useApi } from "@/lib/useApi";

const STATUS = {
  boleh: { title: "Boleh berkegiatan di luar", category: "good" },
  batasi: { title: "Batasi kegiatan di luar", category: "moderate" },
  pindah_ke_dalam: { title: "Pindahkan kegiatan ke dalam ruangan", category: "unhealthy" },
} as const;

/** Halaman publik: link-nya dibagikan sekolah ke guru dan orang tua, jadi tidak perlu login. */
export function SchoolPage({ id }: { id: number }) {
  const { data, status, error, reload } = useApi("schoolStatus", { params: { id } });
  // Status tanggal lain tidak boleh tampil sebagai "boleh" untuk hari ini.
  const today = data?.forDate === wibDate(Date.now()) ? data : null;
  const decision = today && STATUS[today.status];

  return (
    <div className="sky relative flex flex-1 flex-col overflow-hidden" data-category={decision?.category}>
      <div className="mx-auto w-full max-w-2xl px-5 pt-8 sm:px-6 xl:max-w-5xl xl:pr-112">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-xl font-bold focus-visible:outline-(--sky-ink)">
          <LogoMark size={32} />
          AtmoGuard
        </Link>

        {status === "error" ? (
          <div className="mt-8 text-foreground">
            <StateMessage
              tone="error"
              title="Gagal memuat status sekolah"
              description={errorMessage(error)}
              action={{ label: "Coba lagi", onClick: reload }}
            />
          </div>
        ) : !data ? (
          <div className="mt-8" aria-busy="true">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="mt-4 h-28" />
          </div>
        ) : (
          <>
            <h1 className="mt-8 text-2xl font-bold leading-tight">{data.schoolName}</h1>
            {today && decision ? (
              <>
                <p className="mt-1 text-lg">Kegiatan {today.slot} hari ini</p>
                <p className="mt-6 text-5xl font-bold leading-none text-balance">{decision.title}</p>
                <p className="mt-5 text-xl leading-snug">{today.reason}</p>
                <p className="mt-4 text-lg font-bold">
                  Perkiraan AQI {today.aqi} ({aqiInfo(today.aqi).label})
                </p>
              </>
            ) : (
              <p className="mt-6 text-xl leading-snug">
                Status hari ini belum tersedia. Cek kualitas udara di kotamu sebelum berkegiatan di luar.
              </p>
            )}
          </>
        )}
      </div>
      {today && <MegaMendung aqi={today.aqi} />}
    </div>
  );
}
