"use client";

import {
  AQI_CATEGORIES,
  type FamilyMember,
  type FamilyMemberBody,
  type HealthCondition,
  type Location,
  MAX_FAMILY_MEMBERS,
  type Profile,
} from "@atmoguard/shared";
import Link from "next/link";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { ArrowLeftIcon } from "@/components/icons";
import { AqiBadge, Button, CheckOption, Field, Skeleton, StateMessage } from "@/components/ui";
import { aqiCategoryInfo } from "@/lib/aqi";
import { api, errorMessage } from "@/lib/api";
import { HEALTH_CONDITIONS, THRESHOLD_OPTIONS } from "@/lib/data";
import { useApi } from "@/lib/useApi";

/** `null` = daftar, `"new"` = tambah anggota, angka = ubah anggota dengan id itu. */
type Mode = null | "new" | number;

export function FamilyPage() {
  const family = useApi("listFamily", {});
  const [mode, setMode] = useState<Mode>(null);
  const [members, setMembers] = useState<FamilyMember[] | null>(null);
  useEffect(() => {
    if (family.data) setMembers(family.data.members);
  }, [family.data]);

  const editing = typeof mode === "number" ? members?.find((m) => m.id === mode) : undefined;

  function saved(member: FamilyMember) {
    setMembers((prev) => {
      const list = prev ?? [];
      return list.some((m) => m.id === member.id)
        ? list.map((m) => (m.id === member.id ? member : m))
        : [...list, member];
    });
    setMode(null);
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link
        href="/profil"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate hover:text-foreground"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Profil
      </Link>

      {mode !== null ? (
        <MemberForm
          key={String(mode)}
          member={editing}
          onCancel={() => setMode(null)}
          onSaved={saved}
        />
      ) : (
        <>
          <h1 className="mt-2 text-3xl font-bold">Keluarga</h1>
          <p className="mt-3 text-lg">
            Pantau udara di kota keluarga yang tinggal jauh. Kamu dapat peringatan saat udara di kota mereka melewati
            batas yang kamu pilih untuk mereka.
          </p>
          <p className="mt-2 text-slate">
            Peringatan dikirim ke browser yang notifikasinya aktif.{" "}
            <Link href="/peringatan" className="font-semibold text-primary underline">
              Atur notifikasi
            </Link>
          </p>

          {family.status === "error" && !members ? (
            <div className="mt-6">
              <StateMessage
                tone="error"
                title="Gagal memuat anggota keluarga"
                description={errorMessage(family.error)}
                action={{ label: "Coba lagi", onClick: family.reload }}
              />
            </div>
          ) : !members ? (
            <Skeleton className="mt-6 h-48" />
          ) : (
            <>
              {members.length === 0 ? (
                <div className="mt-6">
                  <StateMessage
                    title="Belum ada anggota keluarga"
                    description="Tambahkan orang tua, anak, atau saudara yang ingin kamu pantau."
                  />
                </div>
              ) : (
                <ul className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15">
                  {members.map((m) => (
                    <MemberRow
                      key={m.id}
                      member={m}
                      onEdit={() => setMode(m.id)}
                      onRemoved={() => setMembers((prev) => prev?.filter((x) => x.id !== m.id) ?? null)}
                    />
                  ))}
                </ul>
              )}
              {members.length < MAX_FAMILY_MEMBERS ? (
                <Button fullWidth className="mt-6" onClick={() => setMode("new")}>
                  Tambah anggota keluarga
                </Button>
              ) : (
                <p className="mt-6 text-center text-slate">Maksimal {MAX_FAMILY_MEMBERS} anggota keluarga.</p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Sudah mencapai batas peringatan yang dipilih untuk anggota ini. */
function needsReminder(m: FamilyMember) {
  return (
    m.current !== null &&
    !m.current.stale &&
    AQI_CATEGORIES.indexOf(m.current.category) >= AQI_CATEGORIES.indexOf(m.threshold)
  );
}

function reminderText(m: FamilyMember) {
  const info = aqiCategoryInfo(m.current!.category);
  return `${m.name}, udara di ${m.location.name} sedang ${info.label} (AQI ${m.current!.aqi}). ${info.advice} Kalau harus keluar rumah, pakai masker ya.`;
}

function MemberRow({
  member: m,
  onEdit,
  onRemoved,
}: {
  member: FamilyMember;
  onEdit: () => void;
  onRemoved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const conditions = m.conditions
    .filter((c) => c !== "none")
    .map((c) => HEALTH_CONDITIONS.find((h) => h.id === c)?.label ?? c);

  async function remove() {
    setRemoving(true);
    setError(null);
    try {
      await api("removeFamilyMember", { params: { id: m.id } });
      dialog.current?.close();
      onRemoved();
    } catch (e) {
      setError(errorMessage(e));
      setRemoving(false);
    }
  }

  return (
    <li className="py-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xl font-bold">{m.name}</p>
          <p className="text-slate">
            {m.location.name}, {m.location.province}
          </p>
          {conditions.length > 0 && <p className="mt-1 text-slate">{conditions.join(", ")}</p>}
        </div>
        {m.current ? (
          <AqiBadge aqi={m.current.aqi} showValue className="shrink-0 text-sm" />
        ) : (
          <span className="shrink-0 text-sm text-slate">Belum ada data</span>
        )}
      </div>

      {needsReminder(m) ? (
        <>
          <p className="mt-3 text-lg font-bold">Udara di kota {m.name} perlu diwaspadai.</p>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(reminderText(m))}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-primary px-5 font-semibold text-white hover:brightness-105"
          >
            Kirim pengingat pakai masker
          </a>
        </>
      ) : (
        m.current && <p className="mt-3 text-lg">Udara di kota {m.name} masih di bawah batas peringatan.</p>
      )}

      <div className="mt-3 flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onEdit}>
          Ubah
        </Button>
        <Button variant="secondary" className="flex-1" onClick={() => dialog.current?.showModal()}>
          Hapus
        </Button>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby={`hapus-${m.id}`}
        className="m-auto w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-white p-6 text-foreground backdrop:bg-foreground/50"
      >
        <h2 id={`hapus-${m.id}`} className="text-xl font-bold">
          Hapus {m.name}?
        </h2>
        <p className="mt-2 text-slate">Kamu tidak akan dapat peringatan untuk kota {m.name} lagi.</p>
        {error && (
          <p role="alert" className="mt-3 text-red-700">
            Gagal menghapus: {error}
          </p>
        )}
        <form method="dialog" className="mt-6 flex gap-3">
          <Button variant="secondary" className="flex-1">
            Batal
          </Button>
          <Button type="button" className="flex-1" onClick={remove} disabled={removing}>
            {removing ? "Menghapus" : "Hapus"}
          </Button>
        </form>
      </dialog>
    </li>
  );
}

function MemberForm({
  member,
  onCancel,
  onSaved,
}: {
  member?: FamilyMember;
  onCancel: () => void;
  onSaved: (member: FamilyMember) => void;
}) {
  const [name, setName] = useState(member?.name ?? "");
  const [location, setLocation] = useState<Location | null>(member?.location ?? null);
  const [conditions, setConditions] = useState<HealthCondition[]>(member?.conditions ?? ["elderly"]);
  const [threshold, setThreshold] = useState<Profile["threshold"]>(member?.threshold ?? "sensitive");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sama dengan toggleCondition di OnboardingScreen: "Tidak ada" tidak bisa digabung dengan kondisi lain.
  function toggleCondition(id: HealthCondition) {
    if (id === "none") return setConditions(["none"]);
    setConditions((prev) => {
      const without = prev.filter((c) => c !== "none");
      const next = without.includes(id) ? without.filter((c) => c !== id) : [...without, id];
      return next.length > 0 ? next : ["none"];
    });
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!location) return;
    setSaving(true);
    setError(null);
    const body: FamilyMemberBody = { name: name.trim(), locationId: location.id, conditions, threshold };
    try {
      onSaved(
        member
          ? await api("updateFamilyMember", { params: { id: member.id }, body })
          : await api("addFamilyMember", { body }),
      );
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h1 className="mt-2 text-3xl font-bold">{member ? `Ubah ${member.name}` : "Tambah anggota keluarga"}</h1>

      <div className="mt-6">
        <Field
          label="Nama panggilan"
          hint="Dipakai di notifikasi dan pesan pengingat, misalnya Ibu atau Kakek Budi"
          maxLength={40}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <h2 className="mt-8 text-xl font-bold">Tinggal di kota</h2>
      {location ? (
        <div className="mt-2 flex items-center justify-between gap-4 rounded-2xl border border-primary bg-primary/10 p-4">
          <span>
            <span className="block text-lg font-bold">{location.name}</span>
            <span className="block text-slate">{location.province}</span>
          </span>
          <Button type="button" variant="secondary" onClick={() => setLocation(null)}>
            Ganti
          </Button>
        </div>
      ) : (
        <CityPicker onPick={setLocation} />
      )}

      <h2 className="mt-8 text-xl font-bold">Kondisi kesehatan</h2>
      <p className="text-slate">Boleh pilih lebih dari satu</p>
      <div className="mt-3 space-y-2.5">
        {HEALTH_CONDITIONS.map(({ id, label }) => (
          <CheckOption key={id} label={label} selected={conditions.includes(id)} onClick={() => toggleCondition(id)} />
        ))}
      </div>

      <h2 className="mt-8 text-xl font-bold">Kirim peringatan mulai udara</h2>
      <div className="mt-3 space-y-2.5">
        {THRESHOLD_OPTIONS.map(({ id, label, range }) => (
          <CheckOption
            key={id}
            label={`${label} (AQI ${range})`}
            selected={threshold === id}
            onClick={() => setThreshold(id)}
          />
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-6 text-red-700">
          Gagal menyimpan: {error}
        </p>
      )}
      <Button type="submit" fullWidth className="mt-8" disabled={saving || !location || name.trim() === ""}>
        {saving ? "Menyimpan" : "Simpan"}
      </Button>
      <Button type="button" variant="ghost" fullWidth className="mt-2" onClick={onCancel}>
        Batal
      </Button>
    </form>
  );
}

function CityPicker({ onPick }: { onPick: (location: Location) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // Tunggu pengguna berhenti mengetik agar tidak memanggil API di setiap huruf.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const search = useApi("searchLocations", q.length >= 2 ? { query: { q } } : null);

  return (
    <div className="mt-2">
      <Field
        label="Cari kota"
        hint="Ketik minimal 2 huruf"
        type="search"
        autoComplete="off"
        maxLength={64}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {q.length >= 2 &&
        (search.status === "error" ? (
          <p role="alert" className="mt-2 text-red-700">
            Gagal mencari kota: {errorMessage(search.error)}
          </p>
        ) : search.data && search.data.results.length === 0 ? (
          <p className="mt-2 text-slate">&quot;{q}&quot; tidak ditemukan.</p>
        ) : (
          <ul className="mt-2 divide-y divide-foreground/10 border-y border-foreground/10">
            {search.data?.results.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => onPick(l)}
                  className="flex min-h-12 w-full flex-col justify-center px-1 py-2 text-left hover:bg-foreground/5"
                >
                  <span className="font-semibold">{l.name}</span>
                  <span className="text-sm text-slate">{l.province}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
