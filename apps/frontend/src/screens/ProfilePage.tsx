"use client";

import type { NotificationPrefs, Profile } from "@atmoguard/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, Skeleton, StateMessage, Switch } from "@/components/ui";
import { ChevronRightIcon, LogoutIcon } from "@/components/icons";
import { useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";
import { HEALTH_CONDITIONS, THRESHOLD_OPTIONS } from "@/lib/data";
import { formatMonthYear } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/useApi";

const PREF_ROWS: { key: keyof NotificationPrefs; title: string; subtitle: string }[] = [
  { key: "realtime", title: "Peringatan Udara", subtitle: "Saat udara di kotamu memburuk" },
  { key: "daily", title: "Ringkasan Pagi", subtitle: "Ringkasan harian pukul 07.00" },
  { key: "forecast", title: "Peringatan Prakiraan", subtitle: "Peringatan dini hari dengan udara buruk" },
  { key: "weekly", title: "Laporan Mingguan", subtitle: "Setiap Senin pukul 07.00" },
];

export function ProfilePage() {
  const router = useRouter();
  const { signOut, user } = useSession();
  const signOutDialog = useRef<HTMLDialogElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [dataBusy, setDataBusy] = useState<"export" | "delete" | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const { locationId } = useActiveLocation();
  const profileReq = useApi("getProfile", {});
  const favorites = useApi("listFavorites", {});
  const location = useApi("locationAqi", locationId ? { params: { id: locationId } } : null);

  // Salinan lokal agar toggle terasa instan; dikembalikan jika penyimpanan gagal.
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    if (profileReq.data) setProfile(profileReq.data);
  }, [profileReq.data]);

  async function togglePref(key: keyof NotificationPrefs, value: boolean) {
    if (!profile) return;
    const previous = profile;
    setProfile({ ...profile, prefs: { ...profile.prefs, [key]: value } });
    setSaveError(null);
    try {
      setProfile(await api("updateProfile", { body: { prefs: { [key]: value } } }));
    } catch (e) {
      setProfile(previous);
      setSaveError(errorMessage(e));
    }
  }

  async function handleSignOut() {
    await signOut();
    router.replace("/masuk");
  }

  async function handleExport() {
    setDataError(null);
    setDataBusy("export");
    try {
      const data = await api("exportMe");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `atmoguard-data-saya-${data.exportedAt.slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setDataError(`Gagal mengunduh data: ${errorMessage(e)}`);
    } finally {
      setDataBusy(null);
    }
  }

  async function handleDelete() {
    setDataError(null);
    setDataBusy("delete");
    try {
      await api("deleteMe");
    } catch (e) {
      deleteDialog.current?.close();
      setDataError(`Gagal menghapus akun: ${errorMessage(e)}`);
      setDataBusy(null);
      return;
    }
    // Akunnya sudah terhapus, jadi keluar dari sesi tidak boleh menahan pengguna di halaman ini.
    await signOut().catch(() => {});
    router.replace("/masuk");
  }

  if (profileReq.status === "error") {
    return (
      <div className="mx-auto w-full max-w-2xl px-5 pt-12">
        <StateMessage
          tone="error"
          title="Gagal memuat profil"
          description={errorMessage(profileReq.error)}
          action={{ label: "Coba lagi", onClick: profileReq.reload }}
        />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 pt-12" aria-busy="true">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const thresholdLabel = THRESHOLD_OPTIONS.find((t) => t.id === profile.threshold)?.label;
  const conditionLabels = profile.conditions.map(
    (c) => HEALTH_CONDITIONS.find((h) => h.id === c)?.label ?? c,
  );

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold">Profil</h1>
      {/* Nama dan email dari akun Clerk. Profil di server bisa masih berisi nama sementara. */}
      <p className="mt-5 text-xl font-bold">{user?.displayName || profile.displayName}</p>
      <p className="truncate text-slate">{user?.email || profile.email}</p>

      <Section title="Akun">
        {location.data && <Row label="Lokasi" value={`${location.data.location.name}, ${location.data.location.province}`} />}
        {favorites.data && <Row label="Lokasi favorit" value={String(favorites.data.favorites.length)} />}
        <Row label="Bergabung" value={formatMonthYear(profile.createdAt)} />
      </Section>

      {/* Profil kesehatan */}
      <Section title="Profil Kesehatan">
        <Row label="Kondisi" value={conditionLabels.join(", ")} />
        <Row label="Batas peringatan" value={thresholdLabel} />
        <Link href="/keluarga" className="flex items-center gap-3 py-3.5 hover:bg-foreground/5 active:bg-foreground/10">
          <span className="flex-1">
            <span className="block font-bold">Keluarga</span>
            <span className="block text-slate">Pantau udara di kota keluarga yang tinggal jauh</span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
        </Link>
        <Link href="/laporan" className="flex items-center gap-3 py-3.5 hover:bg-foreground/5 active:bg-foreground/10">
          <span className="flex-1">
            <span className="block font-bold">Laporan mingguan</span>
            <span className="block text-slate">Ringkasan udara untuk dibawa ke dokter</span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
        </Link>
      </Section>

      {user?.isAdmin && (
        <Section title="Admin">
          <Link href="/admin" className="flex items-center gap-3 py-3.5 hover:bg-foreground/5 active:bg-foreground/10">
            <span className="flex-1">
              <span className="block font-bold">Panel admin</span>
              <span className="block text-slate">Cek laporan asap dan kelola tempat udara bersih</span>
            </span>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
          </Link>
        </Section>
      )}

      {/* Preferensi notifikasi */}
      <Section title="Preferensi Notifikasi">
        {PREF_ROWS.map((row) => (
          <ToggleRow
            key={row.key}
            title={row.title}
            subtitle={row.subtitle}
            on={profile.prefs[row.key]}
            onToggle={(value) => togglePref(row.key, value)}
          />
        ))}
      </Section>
      {saveError && (
        <p role="alert" className="mt-2 px-1 text-sm text-red-700">
          Gagal menyimpan: {saveError}
        </p>
      )}

      <Section title="Data Pribadi">
        <button
          type="button"
          onClick={handleExport}
          disabled={dataBusy !== null}
          className="flex w-full items-center gap-3 py-3.5 text-left hover:bg-foreground/5 active:bg-foreground/10 disabled:opacity-50"
        >
          <span className="flex-1">
            <span className="block font-bold">{dataBusy === "export" ? "Menyiapkan data..." : "Unduh data saya"}</span>
            <span className="block text-slate">Profil, kota favorit, keluarga, catatan gejala, dan laporan asap dalam satu file</span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => deleteDialog.current?.showModal()}
          disabled={dataBusy !== null}
          className="flex w-full items-center gap-3 py-3.5 text-left hover:bg-red-500/10 active:bg-red-500/20 disabled:opacity-50"
        >
          <span className="flex-1">
            <span className="block font-bold text-red-700">Hapus akun</span>
            <span className="block text-slate">Hapus akun dan semua datamu dari AtmoGuard</span>
          </span>
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-slate" aria-hidden="true" />
        </button>
      </Section>
      {dataError && (
        <p role="alert" className="mt-2 px-1 text-sm text-red-700">
          {dataError}
        </p>
      )}

      <button
        type="button"
        onClick={() => signOutDialog.current?.showModal()}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 py-3.5 font-semibold text-red-700 transition-colors hover:bg-red-500/20"
      >
        <LogoutIcon className="h-5 w-5" />
        Keluar
      </button>

      <dialog
        ref={signOutDialog}
        aria-labelledby="keluar-judul"
        className="m-auto w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-white p-6 text-foreground backdrop:bg-foreground/50"
      >
        <h2 id="keluar-judul" className="text-xl font-bold">
          Keluar dari AtmoGuard?
        </h2>
        <p className="mt-2 text-slate">Kamu perlu masuk lagi untuk melihat kualitas udara.</p>
        <form method="dialog" className="mt-6 flex gap-3">
          <Button variant="secondary" className="flex-1">
            Batal
          </Button>
          <Button type="button" className="flex-1" onClick={handleSignOut}>
            Keluar
          </Button>
        </form>
      </dialog>

      <dialog
        ref={deleteDialog}
        aria-labelledby="hapus-judul"
        className="m-auto w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-white p-6 text-foreground backdrop:bg-foreground/50"
      >
        <h2 id="hapus-judul" className="text-xl font-bold">
          Hapus akun?
        </h2>
        <p className="mt-2 text-slate">
          Profil, kota favorit, keluarga, catatan gejala, dan laporan asapmu akan dihapus. Akun yang sudah dihapus tidak
          bisa dikembalikan. Unduh datamu dulu kalau masih ingin menyimpannya.
        </p>
        <form method="dialog" className="mt-6 flex gap-3">
          <Button variant="secondary" className="flex-1" disabled={dataBusy === "delete"}>
            Batal
          </Button>
          <Button
            type="button"
            variant="danger"
            className="flex-1"
            onClick={handleDelete}
            disabled={dataBusy === "delete"}
          >
            {dataBusy === "delete" ? "Menghapus..." : "Hapus akun"}
          </Button>
        </form>
      </dialog>

      <p className="mt-4 text-center">
        <Link href="/tentang" className="inline-flex min-h-11 items-center font-bold underline">
          Tentang AtmoGuard
        </Link>
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="mt-2 divide-y divide-foreground/15 border-y border-foreground/15">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-6 py-3.5">
      <span className="shrink-0 text-slate">{label}</span>
      <span className="text-right font-bold">{value}</span>
    </div>
  );
}

function ToggleRow({
  title,
  subtitle,
  on,
  onToggle,
}: {
  title: string;
  subtitle: string;
  on: boolean;
  onToggle: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-3.5">
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        <span className="block text-slate">{subtitle}</span>
      </span>
      <Switch checked={on} onChange={onToggle} label={title} />
    </div>
  );
}
