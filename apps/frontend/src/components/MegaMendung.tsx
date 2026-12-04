export const CLOUD =
  "M-80,10a16,16 0 0 1 8,-30a24,24 0 0 1 40,-18a30,30 0 0 1 52,4a20,20 0 0 1 34,16a14,14 0 0 1 14,28q-18,16 -40,4q-22,18 -48,4q-30,14 -60,-8Z";

/**
 * Awan Mega Mendung yang mengisi sisa ruang langit: makin tinggi AQI, makin besar.
 * Warna dari `.sky` di globals.css.
 */
export function MegaMendung({ aqi }: { aqi: number }) {
  const level = Math.min(aqi, 300) / 300;
  return (
    <div className="pointer-events-none relative mb-4 min-h-32 flex-1 xl:absolute xl:inset-y-0 xl:right-0 xl:w-104" aria-hidden="true">
      <svg
        viewBox="-110 -72 204 112"
        preserveAspectRatio="xMaxYMax meet"
        className="absolute -right-4 bottom-0 w-full transition-[height,max-height] duration-300"
        style={{ height: `${60 + 40 * level}%`, maxHeight: `${10 + 8 * level}rem` }}
        strokeLinejoin="round"
      >
        <path d={CLOUD} fill="var(--cloud-outer)" stroke="var(--cloud-outer)" strokeWidth={32} />
        <path d={CLOUD} fill="var(--cloud-middle)" stroke="var(--cloud-middle)" strokeWidth={16} />
        <path d={CLOUD} fill="var(--cloud-inner)" />
      </svg>
    </div>
  );
}
