"use client";

import { ShelterBodySchema, type CitizenReport, type Shelter, type ShelterBody } from "@atmoguard/shared";
import Link from "next/link";
import { useState, type ReactNode, type SubmitEvent } from "react";
import { ArrowLeftIcon, MapPinIcon } from "@/components/icons";
import { Button, Field, Skeleton, StateMessage, Switch } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";
import { formatHour, formatWeekday } from "@/lib/format";
import { describeReport } from "@/lib/hazeReports";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/useApi";
import { TYPE_LABEL } from "./CleanAirPage";

type Tab = "reports" | "shelters";
type Status = CitizenReport["status"];

const STATUS_LABEL: Record<Status, string> = {
  pending: "Menunggu dicek",
  verified: "Disetujui",
  rejected: "Ditolak",
};

/** Admin memeriksa laporan asap warga dan mengelola daftar tempat udara bersih. */
export function AdminPage() {
  const { user } = useSession();
  const [tab, setTab] = useState<Tab>("reports");

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/profil"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Profil
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Panel admin</h1>

      {!user?.isAdmin ? (
        <div className="mt-6">
          <StateMessage
            title="Halaman ini khusus admin"
            description="Kalau kamu petugas, minta admin AtmoGuard memberi akunmu akses admin."
          />
        </div>
      ) : (
        <>
          <div className="mt-6 flex gap-2" role="group" aria-label="Pilih bagian">
            <TabButton selected={tab === "reports"} onClick={() => setTab("reports")}>
              Laporan warga
            </TabButton>
            <TabButton selected={tab === "shelters"} onClick={() => setTab("shelters")}>
              Tempat udara bersih
            </TabButton>
          </div>
          {tab === "reports" ? <Reports /> : <Shelters />}
        </>
      )}
    </div>
  );
}

function TabButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="min-h-11 rounded-full border border-foreground/30 px-4 text-base font-semibold hover:border-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-white"
    >
      {children}
    </button>
  );
}

function Reports() {
  const [status, setStatus] = useState<Status>("pending");
  const reports = useApi("adminListReports", { query: { status } });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function review(id: number, decision: "verified" | "rejected") {
    setBusyId(id);
    setError(null);
    try {
      await api("adminReviewReport", { params: { id }, body: { status: decision } });
      reports.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusyId(null);
  }

  return (
    <section className="mt-6">
      <label className="flex items-center gap-3">
        <span className="font-semibold">Tampilkan</span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as Status)}
          className="min-h-11 rounded-xl border border-foreground/30 bg-white px-3 text-base"
        >
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className="mt-4 text-red-700">
          Gagal menyimpan: {error}
        </p>
      )}

      {reports.status === "error" ? (
        <div className="mt-4">
          <StateMessage
            tone="error"
            title="Gagal memuat laporan"
            description={errorMessage(reports.error)}
            action={{ label: "Coba lagi", onClick: reports.reload }}
          />
        </div>
      ) : !reports.data ? (
        <Skeleton className="mt-4 h-64" />
      ) : reports.data.reports.length === 0 ? (
        <div className="mt-4">
          <StateMessage title={status === "pending" ? "Tidak ada laporan yang menunggu" : "Belum ada laporan"} />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-foreground/15 border-y border-foreground/15">
          {reports.data.reports.map((r) => (
            <li key={r.id} className="py-5">
              <h2 className="text-lg font-bold">
                {formatWeekday(r.reportedAt)} pukul {formatHour(r.reportedAt)} WIB
              </h2>
              <p className="mt-1">{describeReport(r)}</p>
              {r.note && <p className="mt-1 text-slate">&ldquo;{r.note}&rdquo;</p>}
              <a
                href={`https://www.google.com/maps?q=${r.lat},${r.lon}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center gap-2 font-bold text-primary underline"
              >
                <MapPinIcon className="h-5 w-5" aria-hidden="true" />
                Lihat lokasi
              </a>
              {r.status === "pending" && (
                <div className="mt-2 flex gap-2">
                  <Button disabled={busyId === r.id} onClick={() => review(r.id, "verified")}>
                    Setujui
                  </Button>
                  <Button variant="secondary" disabled={busyId === r.id} onClick={() => review(r.id, "rejected")}>
                    Tolak
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Shelters() {
  const shelters = useApi("adminListShelters", {});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(id: number, action: () => Promise<unknown>) {
    setBusyId(id);
    setError(null);
    try {
      await action();
      shelters.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusyId(null);
    setConfirmId(null);
  }

  return (
    <section className="mt-6">
      <p className="text-lg">Tempat yang tampil di halaman Tempat udara bersih.</p>

      {error && (
        <p role="alert" className="mt-4 text-red-700">
          Gagal menyimpan: {error}
        </p>
      )}

      {shelters.status === "error" ? (
        <div className="mt-4">
          <StateMessage
            tone="error"
            title="Gagal memuat daftar tempat"
            description={errorMessage(shelters.error)}
            action={{ label: "Coba lagi", onClick: shelters.reload }}
          />
        </div>
      ) : !shelters.data ? (
        <Skeleton className="mt-4 h-64" />
      ) : shelters.data.shelters.length === 0 ? (
        <div className="mt-4">
          <StateMessage title="Belum ada tempat" description="Tambahkan tempat pertama lewat formulir di bawah." />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-foreground/15 border-y border-foreground/15">
          {shelters.data.shelters.map((s: Shelter) => (
            <li key={s.id} className="py-5">
              <h2 className="text-lg font-bold">{s.name}</h2>
              <p className="mt-1 text-slate">
                {TYPE_LABEL[s.type]}
                {s.hours ? `, buka ${s.hours}` : ""}
              </p>
              <div className="mt-2 flex min-h-11 items-center justify-between gap-4">
                <span className="font-semibold">Disiapkan saat ada asap</span>
                <Switch
                  checked={s.activeDuringHaze}
                  label={`${s.name} disiapkan saat ada asap`}
                  onChange={(on) =>
                    run(s.id, () => api("adminUpdateShelter", { params: { id: s.id }, body: { activeDuringHaze: on } }))
                  }
                />
              </div>
              {confirmId === s.id ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Hapus {s.name}?</span>
                  <Button
                    disabled={busyId === s.id}
                    onClick={() => run(s.id, () => api("adminDeleteShelter", { params: { id: s.id } }))}
                  >
                    Ya, hapus
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirmId(null)}>
                    Batal
                  </Button>
                </div>
              ) : (
                <Button variant="secondary" className="mt-2" onClick={() => setConfirmId(s.id)}>
                  Hapus
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <AddShelterForm onAdded={shelters.reload} />
    </section>
  );
}

const EMPTY = { name: "", type: "public_building" as ShelterBody["type"], hours: "", lat: "", lon: "", activeDuringHaze: true };

function AddShelterForm({ onAdded }: { onAdded: () => void }) {
  const { geo, coords } = useActiveLocation();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = ShelterBodySchema.safeParse({
      ...form,
      hours: form.hours.trim() || null,
      lat: Number(form.lat.replace(",", ".")),
      lon: Number(form.lon.replace(",", ".")),
    });
    if (!body.success) {
      setError("Periksa lagi nama, lintang, dan bujurnya. Lintang dan bujur harus berupa angka, misalnya -6.2.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api("adminCreateShelter", { body: body.data });
      setForm(EMPTY);
      onAdded();
    } catch (err) {
      setError(errorMessage(err));
    }
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-4">
      <h2 className="text-xl font-bold">Tambah tempat</h2>
      <Field label="Nama tempat" required maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <label className="block">
        <span className="text-sm font-medium">Jenis</span>
        <select
          value={form.type}
          onChange={(e) => set({ type: e.target.value as ShelterBody["type"] })}
          className="mt-1.5 min-h-12 w-full rounded-2xl border border-foreground/30 bg-white px-4 text-base"
        >
          {Object.entries(TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <Field
        label="Jam buka (boleh dikosongkan)"
        placeholder="08.00-16.00"
        maxLength={60}
        value={form.hours}
        onChange={(e) => set({ hours: e.target.value })}
      />
      <div className="flex gap-3">
        <Field label="Lintang" required inputMode="decimal" value={form.lat} onChange={(e) => set({ lat: e.target.value })} />
        <Field label="Bujur" required inputMode="decimal" value={form.lon} onChange={(e) => set({ lon: e.target.value })} />
      </div>
      {geo === "found" && (
        <button
          type="button"
          onClick={() => set({ lat: coords.lat.toFixed(5), lon: coords.lon.toFixed(5) })}
          className="inline-flex min-h-11 items-center gap-2 font-bold text-primary underline"
        >
          <MapPinIcon className="h-5 w-5" aria-hidden="true" />
          Pakai lokasiku sekarang
        </button>
      )}
      <div className="flex min-h-14 items-center justify-between gap-4 border-y border-foreground/15">
        <span className="font-semibold">Disiapkan saat ada asap</span>
        <Switch
          checked={form.activeDuringHaze}
          onChange={(on) => set({ activeDuringHaze: on })}
          label="Disiapkan saat ada asap"
        />
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          Gagal menambah: {error}
        </p>
      )}
      <Button type="submit" fullWidth disabled={saving}>
        {saving ? "Menyimpan" : "Tambah tempat"}
      </Button>
    </form>
  );
}
