"use client";

import Link from "next/link";
import { BellIcon, ChartIcon, HomeIcon, SearchIcon, UserIcon } from "./icons";

export const NAV_ITEMS: { href: string; label: string; Icon: typeof HomeIcon }[] = [
  { href: "/beranda",    label: "Beranda",    Icon: HomeIcon },
  { href: "/kota",       label: "Cari Kota",  Icon: SearchIcon },
  { href: "/peringatan", label: "Peringatan", Icon: BellIcon },
  { href: "/prakiraan",  label: "Prakiraan",  Icon: ChartIcon },
  { href: "/profil",     label: "Profil",     Icon: UserIcon },
];

/** Navigasi pil melayang khusus mobile. Sidebar desktop ada di AppShell. */
export function BottomNav({ activeHref }: { activeHref: string | undefined }) {
  return (
    <nav
      className="lg:hidden print:hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full border border-foreground/10 bg-white px-2 py-2 shadow-lg"
      aria-label="Navigasi utama"
    >
      {NAV_ITEMS.map(({ href, label, Icon }) => {
        const isActive = href === activeHref;
        return (
          <Link
            key={href}
            href={href}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-all ${
              isActive ? "bg-primary/20 text-primary" : "text-slate hover:bg-foreground/10"
            }`}
            aria-current={isActive ? "page" : undefined}
            aria-label={label}
          >
            <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} />
          </Link>
        );
      })}
    </nav>
  );
}
