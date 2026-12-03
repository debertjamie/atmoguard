"use client";

import Link from "next/link";
import { AqiBadge } from "@/components/ui";
import { ALERTS } from "@/lib/data";

/** Belum ada endpoint riwayat peringatan di kontrak API; masih memakai data tiruan. */
export function AlertsPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold">Peringatan</h1>
      <p className="mt-1 text-slate">Contoh notifikasi yang akan kamu terima</p>

      <ul className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15">
        {ALERTS.map((alert) => (
          <li key={alert.id} className="py-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold leading-snug">{alert.title}</h2>
              <AqiBadge aqi={alert.aqi} showValue className="mt-0.5 shrink-0" />
            </div>
            <p className="mt-1 leading-relaxed text-slate">{alert.body}</p>
            <div className="mt-1 flex min-h-11 items-center justify-between text-sm">
              <span className="text-slate">{alert.time}</span>
              {alert.action && (
                <Link href="/prakiraan" className="inline-flex min-h-11 items-center font-bold text-primary underline">
                  {alert.action}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
