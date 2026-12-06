"use client";

import { useEffect, useState } from "react";
import { AqiBadge, Button, StateMessage } from "@/components/ui";
import { useAlerts } from "@/lib/alerts";
import { formatRelative } from "@/lib/format";

const PERMISSION_TEXT = {
  default: "Dapatkan pemberitahuan saat udara di kotamu memburuk.",
  granted: "Notifikasi aktif selama AtmoGuard terbuka di browser.",
  denied: "Notifikasi diblokir. Izinkan notifikasi AtmoGuard di pengaturan browser.",
  unsupported: "Browser ini tidak mendukung notifikasi. Peringatan tetap muncul di halaman ini.",
};

export function AlertsPage() {
  const alerts = useAlerts();
  const [permission, setPermission] = useState<keyof typeof PERMISSION_TEXT | null>(null);
  useEffect(() => setPermission("Notification" in window ? Notification.permission : "unsupported"), []);

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold">Peringatan</h1>
      <p className="mt-1 text-lg text-slate" role="status">
        {permission && PERMISSION_TEXT[permission]}
      </p>
      {permission === "default" && (
        <Button className="mt-4" onClick={async () => setPermission(await Notification.requestPermission())}>
          Aktifkan notifikasi
        </Button>
      )}

      {alerts.length === 0 ? (
        <div className="mt-6">
          <StateMessage
            title="Belum ada peringatan"
            description="Peringatan muncul di sini saat udara di kotamu melewati batas yang kamu pilih di profil."
          />
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-foreground/15 border-y border-foreground/15">
          {alerts.map((alert) => (
            <li key={alert.id} className="py-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold leading-snug">{alert.title}</h2>
                <AqiBadge aqi={alert.aqi} showValue className="mt-0.5 shrink-0" />
              </div>
              <p className="mt-1 leading-relaxed text-slate">{alert.body}</p>
              <p className="mt-1 text-slate">{formatRelative(alert.at)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
