"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { BottomNav, NAV_ITEMS } from "@/components/BottomNav";
import { Logo } from "@/components/Logo";
import { useActiveLocation } from "@/lib/activeLocation";
import { useAirAlerts } from "@/lib/alerts";
import { syncPush } from "@/lib/push";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const { locationId } = useActiveLocation();
  useAirAlerts(locationId);
  useEffect(() => {
    if (locationId !== null) syncPush(locationId).catch(() => {}); // Dicoba lagi saat aplikasi dibuka berikutnya.
  }, [locationId]);
  useEffect(() => {
    // Saat pengembangan, salinan halaman lama membuat perubahan kode tidak terlihat.
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js");
  }, []);
  const activeHref = NAV_ITEMS.find((item) => pathname.startsWith(item.href))?.href;

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {/* Sidebar desktop */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col border-r border-foreground/10 bg-white print:hidden!">
        <div className="flex items-center px-5 py-5 border-b border-foreground/10">
          <Logo size={26} />
        </div>
        <nav className="flex flex-col gap-1 px-3 py-4" aria-label="Navigasi utama">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const isActive = href === activeHref;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                  isActive ? "bg-primary/15 text-primary" : "text-slate hover:bg-foreground/6"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} />
                <span className="text-sm font-semibold">{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Konten */}
      <div className="min-w-0 flex-1 pb-24 lg:pb-0">
        {!online && (
          <p role="status" className="sticky top-0 z-20 bg-foreground px-5 py-2 text-center text-base text-white print:hidden">
            Kamu sedang offline. Yang tampil adalah data terakhir.
          </p>
        )}
        {children}
      </div>

      <BottomNav activeHref={activeHref} />
    </div>
  );
}
