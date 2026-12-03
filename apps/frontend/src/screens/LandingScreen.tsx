"use client";

import { Logo } from "@/components/Logo";
import { MegaMendung } from "@/components/MegaMendung";
import { Button } from "@/components/ui";

const FEATURES = [
  "Lihat AQI kotamu sepanjang hari",
  "Dapat peringatan saat udara melewati batasmu",
  "Rencanakan aktivitas dengan prakiraan 7 hari",
];

export function LandingScreen({ onGetStarted }: { onGetStarted: () => void }) {
  return (
    <div className="sky relative flex flex-1 flex-col overflow-hidden" data-category="good">
      <div className="mx-auto w-full max-w-2xl px-5 pt-8 sm:px-6 xl:max-w-5xl xl:pr-112">
        <Logo size={32} />
        <h1 className="mt-10 text-5xl font-bold leading-none text-balance sm:text-6xl">Bernapas lebih cerdas</h1>
        <ul className="mt-6 space-y-2 text-lg">
          {FEATURES.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <Button className="mt-8 w-full sm:w-auto sm:px-12" onClick={onGetStarted}>
          Mulai
        </Button>
      </div>
      <MegaMendung aqi={50} />
    </div>
  );
}
