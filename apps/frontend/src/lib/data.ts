import type { HealthCondition, Profile } from "@atmoguard/shared";

export interface AlertItem {
  id: string;
  kind: "forecast" | "threshold" | "improved" | "morning";
  title: string;
  body: string;
  time: string;
  aqi: number;
  action?: string;
}

export const ALERTS: AlertItem[] = [
  {
    id: "a1",
    kind: "forecast",
    title: "Kualitas Udara Diperkirakan Buruk",
    body: "AQI diperkirakan mencapai 112 (Tidak Sehat bagi Kelompok Sensitif) pada Jumat, 26 Sep. Pertimbangkan untuk membatasi aktivitas di luar.",
    time: "2 jam lalu",
    aqi: 112,
    action: "Lihat Prakiraan",
  },
  {
    id: "a2",
    kind: "threshold",
    title: "AQI Melewati Batas Sedang",
    body: "Kualitas udara di Tangerang mencapai 95 (Sedang) pukul 14.30. Kelompok sensitif sebaiknya mengurangi paparan di luar.",
    time: "4 jam lalu",
    aqi: 95,
  },
  {
    id: "a3",
    kind: "improved",
    title: "Kualitas Udara Membaik",
    body: "AQI di Jakarta Barat turun ke 42 (Baik). Waktu yang tepat untuk beraktivitas di luar!",
    time: "6 jam lalu",
    aqi: 42,
  },
  {
    id: "a4",
    kind: "forecast",
    title: "Polusi Tinggi Diperkirakan di Bekasi",
    body: "AQI Bekasi diperkirakan mencapai 130 (Tidak Sehat bagi Kelompok Sensitif) akhir pekan ini. Rencanakan aktivitasmu.",
    time: "Kemarin",
    aqi: 130,
  },
  {
    id: "a5",
    kind: "morning",
    title: "Ringkasan Udara Pagi Ini",
    body: "Selamat pagi! AQI di sekitarmu saat ini 70 (Sedang). Aktivitas ringan di luar masih aman dengan kewaspadaan.",
    time: "Hari ini, 07.00",
    aqi: 70,
  },
];

export const HEALTH_CONDITIONS: readonly { id: HealthCondition; label: string }[] = [
  { id: "none", label: "Tidak ada" },
  { id: "asthma", label: "Asma" },
  { id: "heart", label: "Penyakit jantung" },
  { id: "elderly", label: "Lansia (65+)" },
  { id: "children", label: "Anak-anak" },
  { id: "respiratory", label: "Gangguan pernapasan" },
];

export const THRESHOLD_OPTIONS: readonly {
  id: Profile["threshold"];
  label: string;
  range: string;
  aqi: number;
}[] = [
  { id: "moderate", label: "Sedang", range: "51–100", aqi: 75 },
  { id: "sensitive", label: "Tidak Sehat bagi Kelompok Sensitif", range: "101–150", aqi: 125 },
  { id: "unhealthy", label: "Tidak Sehat", range: "151+", aqi: 175 },
];
