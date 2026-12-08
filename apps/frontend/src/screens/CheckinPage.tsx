"use client";

import type { CreateCheckin } from "@atmoguard/shared";
import Link from "next/link";
import { useState, type SubmitEvent } from "react";
import { ArrowLeftIcon } from "@/components/icons";
import { Button, CheckOption, Skeleton, StateMessage, Switch } from "@/components/ui";
import { uniqueLocations, useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";
import { useApi } from "@/lib/useApi";

type Symptom = CreateCheckin["symptoms"][number];

const SYMPTOMS: { id: Symptom; label: string }[] = [
  { id: "tidak_ada", label: "Tidak ada keluhan" },
  { id: "sesak", label: "Sesak napas" },
  { id: "batuk", label: "Batuk" },
  { id: "mata_perih", label: "Mata perih" },
  { id: "tenggorokan_gatal", label: "Tenggorokan gatal" },
];

export function CheckinPage() {
  const { locationId, here } = useActiveLocation();
  const threshold = useApi("personalThreshold", {});
  const [agreed, setAgreed] = useState(false);
  const [saved, setSaved] = useState<Symptom[] | null>(null);

  const failed = threshold.status === "error" ? threshold : locationId === null && here.status === "error" ? here : null;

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
            title="Gagal membuka catatan gejala"
            description={errorMessage(failed.error)}
            action={{ label: "Coba lagi", onClick: failed.reload }}
          />
        </div>
      ) : !threshold.data || locationId === null ? (
        <Skeleton className="mt-4 h-96" />
      ) : saved ? (
        <Saved symptoms={saved} count={threshold.data.nSamples + 1} />
      ) : threshold.data.nSamples === 0 && !agreed ? (
        <Consent onAgree={() => setAgreed(true)} />
      ) : (
        <CheckinForm initialLocationId={locationId} onSaved={setSaved} />
      )}
    </div>
  );
}

/** Data gejala adalah data kesehatan: wajib ada persetujuan terpisah sebelum catatan pertama (UU PDP). */
function Consent({ onAgree }: { onAgree: () => void }) {
  return (
    <>
      <h1 className="mt-2 text-3xl font-bold">Boleh kami simpan catatan gejalamu?</h1>
      <p className="mt-4 text-lg">
        Gejala termasuk data kesehatan. AtmoGuard menyimpannya di akunmu bersama rata-rata PM2.5 24 jam di kotamu,
        lalu menghitungnya di laporan mingguanmu.
      </p>
      <p className="mt-3 text-lg">Kalau tidak setuju, fitur lain tetap bisa kamu pakai.</p>
      <Button fullWidth className="mt-8" onClick={onAgree}>
        Setuju dan lanjut
      </Button>
      <Link href="/beranda" className="mt-2 flex min-h-11 items-center justify-center font-semibold text-primary">
        Tidak sekarang
      </Link>
    </>
  );
}

function CheckinForm({
  initialLocationId,
  onSaved,
}: {
  initialLocationId: number;
  onSaved: (symptoms: Symptom[]) => void;
}) {
  const { here } = useActiveLocation();
  const favorites = useApi("listFavorites", {});
  const active = useApi("locationAqi", { params: { id: initialLocationId } });
  const locations = uniqueLocations([
    active.data?.location,
    here.data?.location,
    ...(favorites.data?.favorites.map((f) => f.location) ?? []),
  ]);

  const [locationId, setLocationId] = useState(initialLocationId);
  const [symptoms, setSymptoms] = useState<Symptom[]>([]);
  const [inhalerUsed, setInhalerUsed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Kunci tetap sama saat mencoba lagi, supaya server tidak mencatat dua kali.
  const [idempotencyKey] = useState(() => String(Date.now()));

  function toggle(id: Symptom) {
    setSymptoms((prev) => {
      if (prev.includes(id)) return prev.filter((s) => s !== id);
      return id === "tidak_ada" ? [id] : [...prev.filter((s) => s !== "tidak_ada"), id];
    });
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const record = await api("createCheckin", { body: { locationId, symptoms, inhalerUsed, idempotencyKey } });
      onSaved(record.symptoms);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h1 className="mt-2 text-3xl font-bold">Apa yang kamu rasakan hari ini?</h1>
      <p className="mt-1 text-slate">Boleh pilih lebih dari satu</p>

      <div className="mt-6 space-y-2.5">
        {SYMPTOMS.map(({ id, label }) => (
          <CheckOption key={id} label={label} selected={symptoms.includes(id)} onClick={() => toggle(id)} />
        ))}
      </div>

      <div className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15">
        <div className="flex min-h-14 items-center justify-between gap-4">
          <span className="font-semibold">Pakai inhaler hari ini</span>
          <Switch checked={inhalerUsed} onChange={setInhalerUsed} label="Pakai inhaler hari ini" />
        </div>
        <label className="flex min-h-14 items-center justify-between gap-4">
          <span className="font-semibold">Kamu berada di</span>
          <select
            value={locationId}
            onChange={(e) => setLocationId(Number(e.target.value))}
            className="min-h-11 min-w-0 rounded-xl border border-foreground/30 bg-white px-3 text-base"
          >
            {locations.length === 0 && <option value={locationId}>Memuat lokasi</option>}
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-red-700">
          Gagal menyimpan: {error}
        </p>
      )}
      <Button type="submit" fullWidth className="mt-6" disabled={saving || symptoms.length === 0}>
        {saving ? "Menyimpan" : "Simpan"}
      </Button>
    </form>
  );
}

function Saved({ symptoms, count }: { symptoms: Symptom[]; count: number }) {
  return (
    <div role="status">
      <h1 className="mt-2 text-3xl font-bold">
        {symptoms.includes("tidak_ada") ? "Syukurlah, tetap jaga napasmu." : "Sudah dicatat. Semoga cepat membaik."}
      </h1>
      <p className="mt-4 text-lg">
        {count === 1 ? "Ini catatan pertamamu." : `Kamu sudah mencatat ${count} kali.`} Jumlahnya tampil di{" "}
        <Link href="/laporan" className="font-semibold text-primary underline">
          laporan mingguanmu
        </Link>
        .
      </p>
      {symptoms.includes("sesak") && (
        <p className="mt-4 text-lg font-bold">Kalau sesaknya berat atau tidak membaik, segera cari bantuan medis.</p>
      )}
      <Link
        href="/beranda"
        className="mt-8 flex min-h-12 items-center justify-center rounded-2xl bg-primary px-5 font-semibold text-white hover:brightness-105"
      >
        Kembali ke Beranda
      </Link>
    </div>
  );
}
