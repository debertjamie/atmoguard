"use client";

import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { MegaMendung } from "@/components/MegaMendung";
import { Skeleton, StateMessage } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { aqiInfo } from "@/lib/aqi";
import { formatCalendarDay, wibDate } from "@/lib/format";
import { useApi } from "@/lib/useApi";

const STATUS = {
  boleh: {
    title: "Boleh berkegiatan di luar",
    category: "good",
    steps: [
      "Olahraga dan upacara di lapangan seperti biasa.",
      "Bermain di luar saat jam istirahat.",
      "Anak yang punya asma tetap membawa obatnya.",
    ],
  },
  batasi: {
    title: "Batasi kegiatan di luar",
    category: "moderate",
    steps: [
      "Ganti lari dan olahraga berat dengan olahraga ringan.",
      "Beri waktu istirahat lebih sering.",
      "Siapkan obat untuk anak yang punya asma. Hentikan kegiatannya kalau ia batuk atau sesak.",
    ],
  },
  pindah_ke_dalam: {
    title: "Pindahkan kegiatan ke dalam ruangan",
    category: "unhealthy",
    steps: [
      "Adakan olahraga, upacara, dan istirahat di dalam ruangan dengan jendela tertutup.",
      "Pakai masker KN95 atau N95 kalau harus keluar ruangan.",
      "Siapkan obat untuk anak yang punya asma. Kalau ia sesak, segera cari bantuan medis.",
    ],
  },
  di_rumah: {
    title: "Sebaiknya belajar dari rumah",
    category: "hazardous",
    steps: [
      "Di rumah saja, tutup jendela, dan hindari kegiatan di luar.",
      "Ikuti pengumuman sekolah tentang cara belajar hari ini.",
      "Pakai masker KN95 atau N95 kalau terpaksa keluar.",
      "Siapkan obat untuk anak yang punya asma. Kalau ia sesak, segera cari bantuan medis.",
    ],
  },
} as const;

/** Halaman publik: link-nya dibagikan sekolah ke guru dan orang tua, jadi tidak perlu login. */
export function SchoolPage({ id }: { id: number }) {
  const { data, status, error, reload } = useApi("schoolStatus", { params: { id } });
  // Status tanggal lain tidak boleh tampil sebagai "boleh" untuk hari ini.
  const today = data?.forDate === wibDate(Date.now()) ? data : null;
  // Kontrak belum punya status ini, jadi ditentukan dari AQI (di atas 200 = Berbahaya).
  const decision = today && STATUS[today.aqi > 200 ? "di_rumah" : today.status];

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
            <h1 className="mt-6 text-3xl font-bold leading-tight">{data.schoolName}</h1>
            {today && decision ? (
              <>
                <p className="mt-1 text-xl">Kegiatan {today.slot} hari ini</p>
                <p className="mt-6 flex items-end gap-2">
                  <span className="text-9xl font-bold leading-[0.8] tracking-tighter">{today.aqi}</span>
                  <span className="text-xl font-medium leading-none">US AQI</span>
                </p>
                <p className="mt-4 text-xl font-bold">Perkiraan udara: {aqiInfo(today.aqi).label}</p>
                <p className="mt-6 text-5xl font-bold leading-none text-balance">{decision.title}</p>
                <p className="mt-4 text-2xl leading-snug">{today.reason}</p>
                <h2 className="mt-8 text-2xl font-bold">Yang {decision === STATUS.boleh ? "bisa" : "perlu"} dilakukan</h2>
                <ul className="mt-2 divide-y divide-current/30 border-y border-current/30 text-xl leading-snug">
                  {decision.steps.map((step) => (
                    <li key={step} className="py-3">
                      {step}
                    </li>
                  ))}
                </ul>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `*${today.schoolName}*
Kegiatan ${today.slot}, ${formatCalendarDay(today.forDate).date}: ${decision.title}.
${today.reason}
${window.location.href}`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-6 flex min-h-12 items-center justify-center rounded-2xl bg-(--sky-ink) px-8 text-xl font-bold text-(--sky) hover:underline focus-visible:outline-(--sky-ink) sm:inline-flex"
                >
                  Bagikan ke WhatsApp
                </a>
              </>
            ) : (
              <p className="mt-6 text-2xl leading-snug">
                Status hari ini belum tersedia. Cek kualitas udara di kotamu sebelum berkegiatan di luar.
              </p>
            )}
            <p className="mt-6">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center text-xl font-bold underline focus-visible:outline-(--sky-ink)"
              >
                Cek udara di kotamu
              </Link>
            </p>
          </>
        )}
      </div>
      {today && <MegaMendung aqi={today.aqi} />}
    </div>
  );
}
