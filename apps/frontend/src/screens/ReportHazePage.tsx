"use client";

import type { CreateReportBody } from "@atmoguard/shared";
import Link from "next/link";
import { useState, type SubmitEvent } from "react";
import { ArrowLeftIcon } from "@/components/icons";
import { Button, CheckOption, Skeleton, StateMessage, Switch } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";

const HAZE_OPTIONS: { id: CreateReportBody["haze"]; label: string }[] = [
  { id: "light", label: "Tipis, langit agak kabur" },
  { id: "moderate", label: "Sedang, gedung jauh mulai tidak terlihat" },
  { id: "thick", label: "Tebal, langit kuning atau abu-abu" },
];

const VISIBILITY_OPTIONS: { id: CreateReportBody["visibility"]; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "reduced", label: "Berkurang" },
  { id: "very_low", label: "Kurang dari 100 meter" },
];

/** Warga melaporkan asap di sekitarnya. Laporan dicek admin sebelum tampil di peta asap. */
export function ReportHazePage() {
  const { geo } = useActiveLocation();
  const [sent, setSent] = useState(false);

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/asap"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Peta asap
      </Link>

      {sent ? (
        <div role="status">
          <h1 className="mt-2 text-3xl font-bold">Terima kasih, laporanmu sudah terkirim</h1>
          <p className="mt-4 text-lg">
            Petugas akan mengeceknya dulu. Setelah disetujui, laporanmu membantu warga sekitar tahu ada asap.
          </p>
          <Link
            href="/asap"
            className="mt-8 flex min-h-12 items-center justify-center rounded-2xl bg-primary px-5 font-semibold text-white hover:brightness-105"
          >
            Kembali ke peta asap
          </Link>
        </div>
      ) : geo === "off" ? (
        <div className="mt-4">
          <StateMessage
            title="Lokasimu belum terbaca"
            description="Laporan asap butuh lokasimu saat ini. Izinkan akses lokasi di pengaturan browser, lalu muat ulang halaman ini."
          />
        </div>
      ) : geo === "searching" ? (
        <Skeleton className="mt-4 h-96" />
      ) : (
        <ReportForm onSent={() => setSent(true)} />
      )}
    </div>
  );
}

function ReportForm({ onSent }: { onSent: () => void }) {
  const { coords } = useActiveLocation();
  const [haze, setHaze] = useState<CreateReportBody["haze"] | null>(null);
  const [visibility, setVisibility] = useState<CreateReportBody["visibility"] | null>(null);
  const [burningSmell, setBurningSmell] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Kunci tetap sama saat mencoba lagi, supaya server tidak mencatat dua kali.
  const [idempotencyKey] = useState(() => String(Date.now()));

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!haze || !visibility) return;
    setSending(true);
    setError(null);
    try {
      await api("createReport", {
        body: { ...coords, haze, visibility, burningSmell, note: note.trim() || null, idempotencyKey },
      });
      onSent();
    } catch (err) {
      setError(errorMessage(err));
      setSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h1 className="mt-2 text-3xl font-bold">Lapor asap di sekitarmu</h1>
      <p className="mt-2 text-lg">
        Laporanmu dicek petugas sebelum tampil di peta asap. Orang lain hanya melihat jaraknya, bukan lokasi persismu.
      </p>

      <fieldset className="mt-6">
        <legend className="text-xl font-bold">Seberapa tebal asapnya?</legend>
        <div className="mt-3 space-y-2.5">
          {HAZE_OPTIONS.map(({ id, label }) => (
            <CheckOption key={id} label={label} selected={haze === id} onClick={() => setHaze(id)} />
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-xl font-bold">Seberapa jauh kamu bisa melihat?</legend>
        <div className="mt-3 space-y-2.5">
          {VISIBILITY_OPTIONS.map(({ id, label }) => (
            <CheckOption key={id} label={label} selected={visibility === id} onClick={() => setVisibility(id)} />
          ))}
        </div>
      </fieldset>

      <div className="mt-6 flex min-h-14 items-center justify-between gap-4 border-y border-foreground/15">
        <span className="font-semibold">Tercium bau terbakar</span>
        <Switch checked={burningSmell} onChange={setBurningSmell} label="Tercium bau terbakar" />
      </div>

      <label className="mt-6 block">
        <span className="font-semibold">Catatan (boleh dikosongkan)</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={280}
          rows={3}
          placeholder="Misalnya: asap datang dari arah ladang di timur"
          className="mt-1.5 w-full rounded-2xl border border-foreground/30 bg-white px-4 py-3 text-base outline-none placeholder:text-slate focus:border-primary"
        />
      </label>

      {error && (
        <p role="alert" className="mt-4 text-red-700">
          Gagal mengirim: {error}
        </p>
      )}
      <Button type="submit" fullWidth className="mt-6" disabled={sending || !haze || !visibility}>
        {sending ? "Mengirim" : "Kirim laporan"}
      </Button>
    </form>
  );
}
