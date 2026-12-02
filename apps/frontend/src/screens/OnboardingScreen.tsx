"use client";

import { useState } from "react";
import { AqiBadge, Button, Switch } from "@/components/ui";
import { ArrowLeftIcon, BellIcon, CheckIcon, SunriseIcon } from "@/components/icons";
import type { HealthCondition, Profile } from "@atmoguard/shared";
import { HEALTH_CONDITIONS, THRESHOLD_OPTIONS } from "@/lib/data";
import { aqiColor } from "@/lib/aqi";

export interface OnboardingResult {
  conditions: HealthCondition[];
  threshold: Profile["threshold"];
  prefs: Pick<Profile["prefs"], "realtime" | "daily" | "forecast">;
}

interface OnboardingScreenProps {
  onBack: () => void;
  onComplete: (result: OnboardingResult) => void;
  saving?: boolean;
  error?: string | null;
}

export function OnboardingScreen({ onBack, onComplete, saving, error }: OnboardingScreenProps) {
  const [step, setStep] = useState<0 | 1>(0);
  const [conditions, setConditions] = useState<HealthCondition[]>(["none"]);
  const [threshold, setThreshold] = useState<Profile["threshold"]>("sensitive");
  const [prefs, setPrefs] = useState({
    realtime: true,
    daily: true,
    forecast: true,
  });

  function toggleCondition(id: HealthCondition) {
    if (id === "none") { setConditions(["none"]); return; }
    setConditions((prev) => {
      const without = prev.filter((c) => c !== "none");
      const next = without.includes(id)
        ? without.filter((c) => c !== id)
        : [...without, id];
      return next.length > 0 ? next : ["none"];
    });
  }

  function handlePrimary() {
    if (step === 0) setStep(1);
    else onComplete({ conditions, threshold, prefs });
  }

  function handleBack() {
    if (step === 1) setStep(0);
    else onBack();
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-6 pb-10 pt-6">
      {/* Header + progress */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate transition-colors hover:bg-white/8"
            aria-label="Kembali"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </button>
          <span className="text-sm font-medium text-slate">Langkah {step + 1} dari 2</span>
        </div>
        <div className="mt-4 flex gap-2">
          {[0, 1].map((i) => (
            <span
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                i <= step ? "bg-primary" : "bg-white/10"
              }`}
            />
          ))}
        </div>
      </div>

      {step === 0 ? (
        <div className="flex flex-1 flex-col animate-fade-up">
          <h1 className="font-outfit text-2xl font-black text-foreground">Profil Kesehatan</h1>
          <p className="mt-1 text-sm text-slate">Bantu kami menyesuaikan peringatan dengan kondisi kesehatanmu</p>
          <div className="mt-6 space-y-2.5">
            {HEALTH_CONDITIONS.map(({ id, label }) => {
              const selected = conditions.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleCondition(id)}
                  aria-pressed={selected}
                  className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? "border-primary bg-primary/10"
                      : "border-white/10 bg-white/4 hover:border-white/20"
                  }`}
                >
                  <span className="font-outfit text-base font-semibold text-foreground">{label}</span>
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-all ${
                      selected
                        ? "border-primary bg-primary text-white"
                        : "border-white/20 text-transparent"
                    }`}
                  >
                    <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col animate-fade-up">
          <h1 className="font-outfit text-2xl font-black text-foreground">Batas Peringatan</h1>
          <p className="mt-1 text-sm text-slate">Kapan kami perlu memberi tahu kamu soal kualitas udara?</p>
          <div className="mt-6 space-y-2.5">
            {THRESHOLD_OPTIONS.map(({ id, label, range, aqi }) => {
              const selected = threshold === id;
              const color = aqiColor(aqi);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThreshold(id)}
                  aria-pressed={selected}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? "border-primary bg-primary/10"
                      : "border-white/10 bg-white/4 hover:border-white/20"
                  }`}
                >
                  <span className="h-9 w-1.5 shrink-0 rounded-full" style={{backgroundColor: color}} />
                  <span className="flex-1">
                    <span className="block font-outfit text-base font-semibold text-foreground">{label}</span>
                    <span className="block text-xs text-slate">AQI {range}</span>
                  </span>
                  <AqiBadge aqi={aqi} showValue />
                </button>
              );
            })}
          </div>

          <div className="mt-6 space-y-2.5">
            <NotifRow
              icon={<BellIcon className="h-5 w-5 text-primary" />}
              title="Peringatan kualitas udara real-time"
              on={prefs.realtime}
              onToggle={() => setPrefs((p) => ({ ...p, realtime: !p.realtime }))}
            />
            <NotifRow
              icon={<SunriseIcon className="h-5 w-5 text-aqi-moderate" />}
              title="Ringkasan AQI harian pukul 07.00"
              on={prefs.daily}
              onToggle={() => setPrefs((p) => ({ ...p, daily: !p.daily }))}
            />
            <NotifRow
              icon={<BellIcon className="h-5 w-5 text-aqi-sensitive" />}
              title="Peringatan Prakiraan"
              subtitle="Peringatan dini hari dengan udara buruk"
              on={prefs.forecast}
              onToggle={() => setPrefs((p) => ({ ...p, forecast: !p.forecast }))}
            />
          </div>
        </div>
      )}

      <div className="mt-8">
        {error && (
          <p role="alert" className="mb-3 text-center text-sm text-red-400">
            {error}
          </p>
        )}
        <Button fullWidth onClick={handlePrimary} disabled={saving}>
          {step === 0 ? "Lanjut" : saving ? "Menyimpan…" : "Mulai Memantau"}
        </Button>
      </div>
    </div>
  );
}

function NotifRow({
  icon,
  title,
  subtitle,
  on,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="glass flex items-center gap-3 rounded-2xl p-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/8">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        {subtitle && <span className="block text-xs text-slate">{subtitle}</span>}
      </span>
      <Switch checked={on} onChange={onToggle} label={title} />
    </div>
  );
}
