import type { AqiCategory } from "./aqi";
import type { ActivityWindow, RecommendationResponse, SchoolStatusResponse } from "./schemas";

type HealthTip = RecommendationResponse["tips"][number];

// Aturan saran dari AQI, dipakai backend dan mock frontend supaya hasilnya sama.

const TIPS = {
  sunrise: { title: "Pilih waktu yang tepat", body: "Pagi hari (05.00–08.00) biasanya kualitas udaranya paling baik.", icon: "sunrise" },
  droplet: { title: "Cukupi minum", body: "Minum 8 gelas air atau lebih agar tubuh lebih kuat menghadapi polutan.", icon: "droplet" },
  mask: { title: "Pakai masker N95", body: "Masker N95 atau KN95 menyaring partikel halus (PM2.5) saat AQI di atas 100.", icon: "mask" },
  wind: { title: "Jaga udara di dalam ruangan", body: "Tutup jendela dan gunakan pembersih udara dengan filter HEPA.", icon: "wind" },
  leaf: { title: "Tambah tanaman hias", body: "Tanaman seperti lili paris membantu menyaring udara secara alami.", icon: "leaf" },
} as const satisfies Record<string, HealthTip>;

const BY_CATEGORY: Record<AqiCategory, Pick<RecommendationResponse, "activity" | "mask" | "tips">> = {
  good: { activity: "Udara baik. Aman untuk olahraga dan aktivitas di luar ruangan.", mask: null, tips: [TIPS.sunrise, TIPS.droplet] },
  moderate: {
    activity: "Aktivitas ringan di luar masih aman. Kurangi olahraga berat jika kamu sensitif.",
    mask: null,
    tips: [TIPS.sunrise, TIPS.droplet, TIPS.leaf],
  },
  sensitive: {
    activity: "Kelompok sensitif sebaiknya membatasi aktivitas berat di luar ruangan.",
    mask: "Pakai masker N95 jika kamu punya asma atau gangguan pernapasan.",
    tips: [TIPS.mask, TIPS.wind, TIPS.droplet],
  },
  unhealthy: {
    activity: "Kurangi aktivitas di luar ruangan, terutama olahraga.",
    mask: "Pakai masker N95 saat keluar rumah.",
    tips: [TIPS.mask, TIPS.wind, TIPS.droplet],
  },
  hazardous: {
    activity: "Tetap di dalam ruangan dan tutup jendela.",
    mask: "Pakai masker N95 bila terpaksa keluar.",
    tips: [TIPS.wind, TIPS.mask],
  },
};

export function adviceForCategory(category: AqiCategory): Pick<RecommendationResponse, "activity" | "mask" | "tips"> {
  const advice = BY_CATEGORY[category];
  return { ...advice, tips: [...advice.tips] };
}

/** Jam aktivitas harian (WIB). */
export const PLAN_ACTIVITIES = [
  { activity: "lari_pagi", start: "05:00", end: "07:30" },
  { activity: "antar_sekolah", start: "06:30", end: "07:30" },
  { activity: "buka_jendela", start: "14:00", end: "16:00" },
] as const;

export function windowStatus(aqi: number): Pick<ActivityWindow, "status" | "advice"> {
  if (aqi <= 100) return { status: "safe", advice: "Kualitas udara aman di jam ini." };
  if (aqi <= 150) return { status: "caution", advice: "Kelompok sensitif sebaiknya mengurangi durasinya." };
  return { status: "avoid", advice: "Udara tidak sehat di jam ini." };
}

/** Jam sekolah (WIB) per sesi. */
export const SCHOOL_SLOTS = { pagi: { start: "06:30", end: "11:00" }, siang: { start: "11:00", end: "15:00" } } as const;

export function schoolDecision(aqi: number): Pick<SchoolStatusResponse, "status" | "reason"> {
  if (aqi <= 100) {
    return { status: "boleh", reason: "Udara diperkirakan baik selama jam sekolah. Olahraga di lapangan bisa seperti biasa." };
  }
  if (aqi <= 150) {
    return { status: "batasi", reason: "Udara kurang baik untuk anak. Batasi olahraga berat di lapangan." };
  }
  return {
    status: "pindah_ke_dalam",
    reason: "Udara diperkirakan tidak sehat selama jam sekolah. Olahraga dan upacara dilakukan di dalam ruangan.",
  };
}
