"use client";

import type { HazeEvent, Location } from "@atmoguard/shared";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { CLOUD } from "@/components/MegaMendung";
import { Skeleton, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { errorMessage } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { describeReport } from "@/lib/hazeReports";
import { useApi } from "@/lib/useApi";

/** Arah titik api dilihat dari kota, dalam radian searah jarum jam dari utara. */
function bearing(from: Location, to: HazeEvent["hotspot"]) {
  const east = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  return Math.atan2(east, to.lat - from.lat);
}

export function HazePage() {
  const { locationId, here } = useActiveLocation();
  const current = useApi("locationAqi", locationId ? { params: { id: locationId } } : null);
  const location = current.data?.location;
  const haze = useApi("haze", location ? { query: { lat: location.lat, lon: location.lon } } : null);

  const failed = [haze, current, here].find((r) => r.status === "error" && !(r === here && locationId !== null));
  const events = haze.data?.events;
  // Hanya kelompok besar yang angin bawa ke kota yang dianggap bisa membawa asap.
  const toward = events?.some((e) => e.large && e.windToward) ?? false;

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/beranda"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Beranda
      </Link>

      {failed ? (
        <div className="mt-4">
          <StateMessage
            tone="error"
            title="Gagal memuat peta asap"
            description={errorMessage(failed.error)}
            action={{ label: "Coba lagi", onClick: failed.reload }}
          />
        </div>
      ) : !location || !events ? (
        <Skeleton className="mt-4 h-96" />
      ) : events.length === 0 ? (
        <>
          <h1 className="mt-2 text-3xl font-bold text-balance">
            Tidak ada titik api dalam 300 km dari {location.name}
          </h1>
          <p className="mt-3 text-lg">
            Ini dari pantauan satelit NASA dalam 24 jam terakhir. Kalau kamu mencium bau asap, tetap pakai masker.
          </p>
          <Link href="/kota" className="mt-4 inline-flex min-h-11 items-center text-lg font-bold underline">
            Cek kota lain
          </Link>
        </>
      ) : (
        <>
          <h1 className="mt-2 text-3xl font-bold text-balance">
            {toward
              ? `Asap dari titik api bisa menuju ${location.name}`
              : `Ada titik api di sekitar ${location.name}, tetapi asapnya kemungkinan tidak sampai`}
          </h1>
          <p className="mt-3 text-lg">
            {toward
              ? "Waktu tibanya belum bisa diperkirakan. Tutup jendela dan pakai masker kalau keluar rumah."
              : "Titik apinya kecil atau angin tidak ke arah kotamu. Arah angin bisa berubah, jadi cek lagi nanti dan pakai masker kalau mencium bau asap."}
          </p>
          <HazeMap location={location} events={events} />
          <ol className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15">
            {events.map((e, i) => (
              <li key={e.id} className="flex gap-4 py-4">
                <span className="text-2xl font-bold leading-tight">{i + 1}</span>
                <div>
                  <h2 className="text-lg font-bold">
                    Titik api {Math.round(e.distanceKm)} km di arah {e.direction}
                  </h2>
                  <p>
                    {e.hotspotCount} titik terpantau satelit, terakhir {formatRelative(e.detectedAt)}
                  </p>
                  <p className="text-slate">{e.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {location && !failed && <CitizenReports location={location} />}
    </div>
  );
}

/** Laporan warga yang sudah dicek admin. Tanpa titik persis, hanya jaraknya. */
function CitizenReports({ location }: { location: Location }) {
  const reports = useApi("nearbyReports", { query: { lat: location.lat, lon: location.lon } });

  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold">Laporan warga 24 jam terakhir</h2>
      {reports.status === "error" ? (
        <p className="mt-2 text-slate">Laporan warga belum bisa dimuat. {errorMessage(reports.error)}</p>
      ) : !reports.data ? (
        <Skeleton className="mt-3 h-24" />
      ) : reports.data.reports.length === 0 ? (
        <p className="mt-2 text-lg">Belum ada laporan asap dari warga di sekitar {location.name}.</p>
      ) : (
        <ul className="mt-3 divide-y divide-foreground/15 border-y border-foreground/15">
          {reports.data.reports.map((r) => (
            <li key={r.id} className="py-4">
              <p className="text-lg font-bold">{describeReport(r)}</p>
              <p className="text-slate">
                Sekitar {Math.max(1, Math.round(r.distanceKm))} km dari pusat kota, {formatRelative(r.reportedAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Link
        href="/lapor-asap"
        className="mt-4 flex min-h-12 items-center justify-center rounded-2xl border border-foreground/20 bg-white px-5 font-semibold hover:bg-foreground/5"
      >
        Lapor asap di sekitarmu
      </Link>
    </section>
  );
}

const CENTER = 170;
const RADIUS = 130;

/** Peta arah: kota di tengah, utara di atas, jarak sesuai skala lingkaran. */
function HazeMap({ location, events }: { location: Location; events: HazeEvent[] }) {
  const farthest = Math.max(...events.map((e) => e.distanceKm));
  const scaleKm = [50, 100, 150, 200, 300, 500].find((km) => km >= farthest) ?? Math.ceil(farthest);

  return (
    <svg
      viewBox="0 0 340 340"
      role="img"
      aria-label={`Peta arah titik api di sekitar ${location.name}. Rinciannya ada di daftar di bawah.`}
      className="sky mx-auto mt-6 w-full max-w-md rounded-2xl"
      data-category="sensitive"
      fill="currentColor"
      fontSize={14}
      fontWeight={700}
      textAnchor="middle"
    >
      {[1, 0.5].map((part) => (
        <g key={part}>
          <circle cx={CENTER} cy={CENTER} r={RADIUS * part} fill="none" stroke="currentColor" strokeOpacity={0.35} />
          <text x={CENTER} y={CENTER + RADIUS * part - 6} fontSize={12}>
            {scaleKm * part} km
          </text>
        </g>
      ))}
      <text x={CENTER} y={24}>U</text>
      <text x={CENTER} y={328}>S</text>
      <text x={322} y={CENTER + 5}>T</text>
      <text x={18} y={CENTER + 5}>B</text>

      {events.map((e, i) => {
        const angle = bearing(location, e.hotspot);
        const r = (e.distanceKm / scaleKm) * RADIUS;
        const x = CENTER + Math.sin(angle) * r;
        const y = CENTER - Math.cos(angle) * r;
        return (
          <g key={e.id}>
            <line
              x1={x}
              y1={y}
              x2={CENTER}
              y2={CENTER}
              stroke="var(--cloud-outer)"
              strokeWidth={4}
              strokeDasharray="2 9"
              strokeLinecap="round"
            />
            <g transform={`translate(${x} ${y}) scale(0.24)`} strokeLinejoin="round">
              <path d={CLOUD} fill="var(--cloud-outer)" stroke="var(--cloud-outer)" strokeWidth={32} />
              <path d={CLOUD} fill="var(--cloud-inner)" />
            </g>
            <text x={x} y={y + 2}>
              {i + 1}
            </text>
          </g>
        );
      })}

      <circle cx={CENTER} cy={CENTER} r={7} />
      <text x={CENTER} y={CENTER - 14} stroke="var(--sky)" strokeWidth={4} paintOrder="stroke">
        {location.name}
      </text>
    </svg>
  );
}
