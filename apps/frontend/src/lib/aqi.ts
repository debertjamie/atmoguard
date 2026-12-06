import { categoryForAqi, type AqiCategory } from "@atmoguard/shared";

export type { AqiCategory };

/**
 * Tampilan kategori AQI. Batas kategori diambil dari @atmoguard/shared;
 * file ini hanya berisi teks dan warna (token CSS di globals.css).
 */
export interface AqiInfo {
  category: AqiCategory;
  label: string;
  shortLabel: string;
  range: string;
  /** Ajakan singkat untuk judul besar. */
  headline: string;
  advice: string;
  /** Warna utama kategori. */
  color: string;
  /** Warna teks di atas `color` (kontras ≥ 4.5:1). */
  onColor: string;
  /** Latar transparan bernuansa kategori. */
  tint: string;
}

const TEXT: Record<AqiCategory, Pick<AqiInfo, "label" | "shortLabel" | "range" | "headline" | "advice">> = {
  good: {
    label: "Baik",
    shortLabel: "Baik",
    range: "0–50",
    headline: "Buka jendela, udaranya lagi enak.",
    advice: "Kualitas udara baik. Aman untuk beraktivitas di luar ruangan seperti biasa.",
  },
  moderate: {
    label: "Sedang",
    shortLabel: "Sedang",
    range: "51–100",
    headline: "Boleh keluar. Kalau gampang sesak, pelan-pelan saja.",
    advice: "Kualitas udara sedikit menurun. Orang yang sangat sensitif sebaiknya berhati-hati.",
  },
  sensitive: {
    label: "Tidak Sehat bagi Kelompok Sensitif",
    shortLabel: "Sensitif",
    range: "101–150",
    headline: "Punya asma? Olahraga di dalam dulu.",
    advice: "Kelompok sensitif dapat terdampak. Kurangi aktivitas berat di luar ruangan.",
  },
  unhealthy: {
    label: "Tidak Sehat",
    shortLabel: "Tidak Sehat",
    range: "151–200",
    headline: "Tutup jendela, pakai masker kalau keluar.",
    advice: "Semua orang dapat merasakan dampaknya. Kurangi aktivitas di luar dan pakai masker.",
  },
  hazardous: {
    label: "Berbahaya",
    shortLabel: "Berbahaya",
    range: "201+",
    headline: "Tetap di dalam rumah.",
    advice: "Tingkat darurat kesehatan. Tetap di dalam ruangan dengan udara yang tersaring.",
  },
};

export function aqiCategoryInfo(category: AqiCategory): AqiInfo {
  const color = `var(--color-aqi-${category})`;
  return {
    category,
    ...TEXT[category],
    color,
    onColor: `var(--color-aqi-${category}-fg)`,
    tint: `color-mix(in srgb, ${color} 16%, transparent)`,
  };
}

export function aqiInfo(aqi: number): AqiInfo {
  return aqiCategoryInfo(categoryForAqi(aqi));
}

export function aqiColor(aqi: number): string {
  return aqiInfo(aqi).color;
}
