interface LogoMarkProps {
  size?: number;
}

/** Perisai dengan tepi atas awan. Di dalam `.sky` warnanya mengikuti langit supaya selalu terbaca. */
export function LogoMark({ size = 48 }: LogoMarkProps) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <g fill="var(--sky-ink, var(--color-primary))" stroke="var(--sky-ink, var(--color-primary))" strokeWidth={10}>
        <circle cx="27" cy="37" r="13" />
        <circle cx="50" cy="28" r="17" />
        <circle cx="73" cy="37" r="13" />
        <path d="M14 37V52C14 70 32 83 50 89C68 83 86 70 86 52V37Z" />
      </g>
      <path
        d="M30 50q6-7.5 12 0M58 50q6-7.5 12 0M40.5 62q9.5 10 19 0"
        fill="none"
        stroke="var(--sky, #fff)"
        strokeWidth={6}
      />
    </svg>
  );
}

interface LogoProps {
  size?: number;
  textClassName?: string;
}

/** Full AtmoGuard lockup: shield mark + two-tone wordmark. */
export function Logo({ size = 36, textClassName }: LogoProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={size} />
      <span
        className={`font-bold leading-none ${textClassName ?? ""}`}
        style={{ fontSize: size * 0.62 }}
      >
        <span className="text-foreground">Atmo</span>
        <span className="text-primary">Guard</span>
      </span>
    </span>
  );
}
