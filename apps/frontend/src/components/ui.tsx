"use client";

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { aqiInfo } from "@/lib/aqi";

type ButtonVariant = "primary" | "secondary" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-white shadow-sm hover:brightness-105 active:brightness-95",
  secondary:
    "bg-secondary text-foreground hover:bg-white/[0.12] active:bg-white/[0.18] border border-white/10",
  ghost: "bg-transparent text-slate hover:bg-white/[0.08]",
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
      className={`font-outfit font-semibold rounded-2xl px-5 py-3.5 text-base leading-none transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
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
      <span className="font-outfit text-sm font-medium text-foreground">{label}</span>
      <input
        className={`mt-1.5 w-full rounded-2xl border border-white/10 bg-white/6 px-4 py-3.5 text-base text-foreground outline-none transition-colors placeholder:text-white/30 focus:border-primary ${className}`}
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
      className={`rounded-2xl border border-white/10 bg-white/6 p-5 shadow-sm backdrop-blur-md ${className}`}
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
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        checked ? "bg-primary" : "bg-white/15"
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
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-2xl bg-white/8 ${className}`}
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
          : "border-white/10 bg-white/4"
      }`}
    >
      <p className="font-outfit text-base font-semibold text-foreground">{title}</p>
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
