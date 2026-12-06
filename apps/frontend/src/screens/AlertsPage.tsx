"use client";

import { useEffect, useState } from "react";
import { AqiBadge, Button, StateMessage } from "@/components/ui";
import { useActiveLocation } from "@/lib/activeLocation";
import { useAlerts } from "@/lib/alerts";
import { errorMessage } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { currentSubscription, disablePush, enablePush, isPushSupported } from "@/lib/push";

type Status = "default" | "push" | "open" | "denied" | "unsupported";

const STATUS_TEXT: Record<Status, string> = {
  default: "Dapatkan pemberitahuan saat udara di kotamu memburuk.",
  push: "Notifikasi aktif, juga saat AtmoGuard tertutup.",
  open: "Notifikasi aktif selama AtmoGuard terbuka di browser.",
  denied: "Notifikasi diblokir. Izinkan notifikasi AtmoGuard di pengaturan browser.",
  unsupported: "Browser ini tidak mendukung notifikasi. Peringatan tetap muncul di halaman ini.",
};

export function AlertsPage() {
  const alerts = useAlerts();
  const { locationId } = useActiveLocation();
  const [status, setStatus] = useState<Status | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!("Notification" in window)) return setStatus("unsupported");
    if (Notification.permission === "denied") return setStatus("denied");
    void currentSubscription().then((sub) =>
      setStatus(sub ? "push" : Notification.permission === "granted" ? "open" : "default"),
    );
  }, []);

  async function turnOn() {
    if (!isPushSupported()) {
      const permission = await Notification.requestPermission();
      setStatus(permission === "granted" ? "open" : permission === "denied" ? "denied" : "default");
      return;
    }
    if (locationId === null) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await enablePush(locationId);
      if (result === "on") setStatus("push");
      else if (result === "denied") setStatus(Notification.permission === "denied" ? "denied" : "default");
      else {
        setStatus("open");
        setNote("Notifikasi saat aplikasi tertutup belum tersedia di server.");
      }
    } catch (err) {
      const blocked = err instanceof DOMException && err.name === "NotAllowedError";
      setNote(blocked ? STATUS_TEXT.denied : `Gagal mengaktifkan notifikasi: ${errorMessage(err)}`);
    }
    setBusy(false);
  }

  async function turnOff() {
    setBusy(true);
    await disablePush().catch(() => {});
    setStatus(Notification.permission === "granted" ? "open" : "default");
    setNote(null);
    setBusy(false);
  }

  const canUpgrade = status === "open" && isPushSupported() && !note;

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-10 pt-12 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold">Peringatan</h1>
      <p className="mt-1 text-lg text-slate" role="status">
        {status && STATUS_TEXT[status]}
        {status === "open" && !isPushSupported() && " Di iPhone, tambahkan AtmoGuard ke Layar Utama dulu."}
      </p>
      {note && <p className="mt-1 text-lg">{note}</p>}
      {(status === "default" || canUpgrade) && (
        <Button className="mt-4" disabled={busy} onClick={turnOn}>
          {status === "default" ? "Aktifkan notifikasi" : "Aktifkan juga saat aplikasi tertutup"}
        </Button>
      )}
      {status === "push" && (
        <Button variant="secondary" className="mt-4" disabled={busy} onClick={turnOff}>
          Matikan notifikasi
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
