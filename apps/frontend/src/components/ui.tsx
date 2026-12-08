"use client";

import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { aqiInfo } from "@/lib/aqi";
import { CheckIcon } from "./icons";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-white shadow-sm hover:brightness-105 active:brightness-95",
  secondary:
    "bg-white text-foreground hover:bg-foreground/5 active:bg-foreground/10 border border-foreground/20",
  ghost: "bg-transparent text-slate hover:bg-foreground/[0.08]",
  danger: "bg-red-700 text-white shadow-sm hover:bg-red-800 active:bg-red-900",
};

export function Button({
  variant = "primary",
  fullWidth,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={`font-semibold rounded-2xl px-5 py-3.5 text-base leading-none transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
        variants[variant]
      } ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Field({ label, hint, className = "", ...rest }: FieldProps) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <input
        className={`mt-1.5 w-full rounded-2xl border border-foreground/30 bg-white px-4 py-3.5 text-base text-foreground outline-none transition-colors placeholder:text-slate focus:border-primary ${className}`}
        {...rest}
      />
      {hint && <span className="mt-1 block text-xs text-slate">{hint}</span>}
    </label>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-foreground/10 bg-white p-5 ${className}`}
    >
      {children}
    </div>
  );
}

export function Pill({
  children,
  color,
  background,
}: {
  children: ReactNode;
  color: string;
  background: string;
}) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{color, backgroundColor: background}}
    >
      {children}
    </span>
  );
}

/** Label kategori AQI: selalu ada teks, tidak hanya warna. */
export function AqiBadge({
  aqi,
  showValue = false,
  short = true,
  className = "",
}: {
  aqi: number;
  showValue?: boolean;
  short?: boolean;
  className?: string;
}) {
  const info = aqiInfo(aqi);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}
      style={{ color: info.onColor, backgroundColor: info.color }}
    >
      {showValue && <span className="font-bold">{aqi}</span>}
      {short ? info.shortLabel : info.label}
    </span>
  );
}

/** Baris pilihan dengan tanda centang. */
export function CheckOption({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-all ${
        selected ? "border-primary bg-primary/10" : "border-foreground/20 bg-white hover:border-foreground/40"
      }`}
    >
      <span className="text-base font-semibold text-foreground">{label}</span>
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-all ${
          selected ? "border-primary bg-primary text-white" : "border-foreground/20 text-transparent"
        }`}
      >
        <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
    </button>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
        checked ? "bg-primary" : "bg-foreground/30"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

/** Placeholder saat data dimuat. */
/**
 * Muncul setelah 5 detik menunggu. Server API tidur saat sepi, jadi permintaan pertama bisa butuh hingga satu menit.
 */
export function SlowNotice({ className = "mt-4" }: { className?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p role="status" className={`${className} text-lg`}>
      {slow && "Server sedang dinyalakan. Mohon tunggu sebentar, biasanya kurang dari satu menit."}
    </p>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-2xl bg-foreground/8 ${className}`}
    />
  );
}

/** Pesan kosong/gagal/offline, dengan aksi opsional (mis. "Coba lagi"). */
export function StateMessage({
  title,
  description,
  tone = "neutral",
  action,
}: {
  title: string;
  description?: string;
  tone?: "neutral" | "error";
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-col items-center rounded-2xl border p-6 text-center ${
        tone === "error"
          ? "border-red-500/30 bg-red-500/10"
          : "border-foreground/10 bg-white"
      }`}
    >
      <p className="text-base font-semibold text-foreground">{title}</p>
      {description && (
        <p className="mt-1 max-w-xs text-sm leading-relaxed text-slate">{description}</p>
      )}
      {action && (
        <Button variant="secondary" className="mt-4" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

/** Tombol teks kecil untuk memuat ulang data, dipakai di samping "Diperbarui ...". */
export function RefreshButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="inline-flex min-h-11 items-center font-bold underline disabled:no-underline disabled:opacity-70"
    >
      {loading ? "Memperbarui…" : "Perbarui"}
    </button>
  );
}
