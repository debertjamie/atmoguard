import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export const metadata: Metadata = { title: "Tentang" };

const TEAM = [
  { name: "Muhammad Falah Aufa Anggara", role: "Backend dan cloud" },
  { name: "Debert Jamie Chanderson", role: "Frontend" },
  { name: "Harum Satiti Astyanti", role: "Data dan AI" },
];

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-8 sm:px-6 lg:px-8">
      <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-xl font-bold">
        <LogoMark size={32} />
        AtmoGuard
      </Link>
      <h1 className="mt-6 text-4xl font-bold leading-tight text-balance">Cek udara sebelum keluar rumah</h1>
      <p className="mt-4 text-xl leading-relaxed">
        AtmoGuard memberi tahu apakah udara di kotamu aman, kapan waktu yang baik untuk beraktivitas, dan apa yang
        perlu disiapkan saat udara memburuk.
      </p>
      <p className="mt-4 text-xl leading-relaxed">
        Aplikasi ini dibuat untuk semua orang, terutama ibu hamil, anak-anak, lansia, dan penderita penyakit
        pernapasan.
      </p>

      <h2 className="mt-10 text-2xl font-bold">Kelompok Dua Empat</h2>
      <dl className="mt-2 divide-y divide-foreground/15 border-y border-foreground/15 text-lg">
        {TEAM.map(({ name, role }) => (
          <div key={name} className="py-3.5">
            <dt className="font-bold">{name}</dt>
            <dd className="text-slate">{role}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-lg leading-relaxed text-slate">
        Senior Project, Departemen Teknik Elektro dan Teknologi Informasi, Universitas Gadjah Mada.
      </p>

      <Link
        href="/beranda"
        className="mt-8 flex min-h-12 items-center justify-center rounded-2xl bg-primary px-8 text-lg font-bold text-white hover:underline sm:inline-flex"
      >
        Cek udara di kotamu
      </Link>
    </div>
  );
}
