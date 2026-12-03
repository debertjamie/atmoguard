"use client";

import type { NotificationPrefs, Profile } from "@atmoguard/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Skeleton, StateMessage, Switch } from "@/components/ui";
import { LogoMark } from "@/components/Logo";
import {
  BellIcon,
  ChartIcon,
  ChevronRightIcon,
  LogoutIcon,
  MapPinIcon,
  SettingsIcon,
  SunriseIcon,
} from "@/components/icons";
import { useActiveLocation } from "@/lib/activeLocation";
import { api, errorMessage } from "@/lib/api";
import { HEALTH_CONDITIONS, THRESHOLD_OPTIONS } from "@/lib/data";
import { formatMonthYear } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/useApi";

const PREF_ROWS: { key: keyof NotificationPrefs; title: string; subtitle: string; icon: React.ReactNode }[] = [
  { key: "realtime", title: "Peringatan Push", subtitle: "Peringatan AQI seketika", icon: <BellIcon className="h-5 w-5 text-primary" /> },
  { key: "daily", title: "Ringkasan Pagi", subtitle: "Ringkasan harian pukul 07.00", icon: <SunriseIcon className="h-5 w-5 text-aqi-moderate" /> },
  { key: "forecast", title: "Peringatan Prakiraan", subtitle: "Peringatan dini hari dengan udara buruk", icon: <ChartIcon className="h-5 w-5 text-aqi-sensitive" /> },
  { key: "weekly", title: "Laporan Mingguan", subtitle: "Ringkasan kualitas udara", icon: <ChartIcon className="h-5 w-5 text-primary" /> },
];

export function ProfilePage() {
  const router = useRouter();
  const { signOut } = useSession();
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
  const stats = [
    { label: "Lokasi Favorit", value: favorites.data ? String(favorites.data.favorites.length) : "–" },
    { label: "Bergabung", value: formatMonthYear(profile.createdAt) },
  ];

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="font-outfit text-2xl font-black text-foreground">Profil</h1>
        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/8 text-slate"
          aria-label="Pengaturan"
        >
          <SettingsIcon className="h-5 w-5" />
        </button>
      </div>

      {/* Identitas */}
      <div className="mt-5 rounded-2xl border border-white/10 bg-linear-to-br from-primary/10 to-transparent p-5 shadow-sm backdrop-blur-md flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full" style={{backgroundColor: "rgba(0, 230, 177, 0.12)"}}>
          <LogoMark size={44} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-outfit text-lg font-bold text-foreground">{profile.displayName}</p>
          <p className="truncate text-sm text-slate">{profile.email}</p>
          {location.data && (
            <span className="mt-1 inline-flex items-center gap-1 text-xs text-slate">
              <MapPinIcon className="h-3 w-3" /> {location.data.location.name},{" "}
              {location.data.location.province}
            </span>
          )}
        </div>
      </div>

      {/* Statistik */}
      <div className="mt-4 grid grid-cols-2 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="glass rounded-2xl p-3.5 text-center">
            <p className="font-outfit text-xl font-black text-primary">{s.value}</p>
            <p className="mt-0.5 text-[10px] font-medium text-slate">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Profil kesehatan */}
      <Section title="Profil Kesehatan">
        <div className="flex flex-wrap gap-2 p-4">
          {conditionLabels.map((label) => (
            <span
              key={label}
              className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
            >
              {label}
            </span>
          ))}
        </div>
        <Row
          label="Batas Peringatan"
          value={thresholdLabel}
          icon={<BellIcon className="h-5 w-5 text-aqi-sensitive" />}
        />
      </Section>

      {/* Preferensi notifikasi */}
      <Section title="Preferensi Notifikasi">
        {PREF_ROWS.map((row) => (
          <ToggleRow
            key={row.key}
            icon={row.icon}
            title={row.title}
            subtitle={row.subtitle}
            on={profile.prefs[row.key]}
            onToggle={(value) => togglePref(row.key, value)}
          />
        ))}
      </Section>
      {saveError && (
        <p role="alert" className="mt-2 px-1 text-sm text-red-400">
          Gagal menyimpan: {saveError}
        </p>
      )}

      {/* Umum */}
      <Section title="Umum">
        <Row label="Riwayat AQI Saya" icon={<ChartIcon className="h-5 w-5 text-slate" />} chevron />
        <Row label="Pengaturan Aplikasi" icon={<SettingsIcon className="h-5 w-5 text-slate" />} chevron />
      </Section>

      <button
        type="button"
        onClick={handleSignOut}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 py-3.5 font-outfit font-semibold text-red-400 transition-colors hover:bg-red-500/20"
      >
        <LogoutIcon className="h-5 w-5" />
        Keluar
      </button>

      <p className="mt-6 text-center text-xs text-slate">AtmoGuard v1.0.0 · Kelompok Dua Empat</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <h2 className="mb-2 px-1 font-outfit text-sm font-bold text-slate">{title}</h2>
      <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/4 shadow-sm backdrop-blur-md">
        {children}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  icon,
  chevron,
}: {
  label: string;
  value?: string;
  icon: React.ReactNode;
  chevron?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/8">
        {icon}
      </span>
      <span className="flex-1 text-sm font-medium text-foreground">{label}</span>
      {value && <span className="text-right text-sm text-slate">{value}</span>}
      {chevron && <ChevronRightIcon className="h-4 w-4 text-slate" />}
    </div>
  );
}

function ToggleRow({
  icon,
  title,
  subtitle,
  on,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  on: boolean;
  onToggle: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/8">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-xs text-slate">{subtitle}</span>
      </span>
      <Switch checked={on} onChange={onToggle} label={title} />
    </div>
  );
}
