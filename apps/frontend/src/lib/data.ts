export interface LocationReading {
  id: string;
  city: string;
  region: string;
  aqi: number;
  pm25: number;
  pm10: number;
  o3: number;
  no2: number;
  co: number;
}

/** Data tiruan sesuai prototipe Figma. */
export const LOCATIONS: LocationReading[] = [
  { id: "wjkt", city: "Jakarta Barat", region: "DKI Jakarta", aqi: 70, pm25: 21, pm10: 48, o3: 32, no2: 18, co: 0.6 },
  { id: "cjkt", city: "Jakarta Pusat", region: "DKI Jakarta", aqi: 88, pm25: 29, pm10: 61, o3: 41, no2: 24, co: 0.8 },
  { id: "tang", city: "Tangerang", region: "Banten", aqi: 95, pm25: 33, pm10: 70, o3: 44, no2: 27, co: 0.9 },
  { id: "bksi", city: "Bekasi", region: "Jawa Barat", aqi: 112, pm25: 42, pm10: 88, o3: 52, no2: 31, co: 1.1 },
  { id: "depk", city: "Depok", region: "Jawa Barat", aqi: 60, pm25: 17, pm10: 40, o3: 28, no2: 15, co: 0.5 },
  { id: "bogr", city: "Bogor", region: "Jawa Barat", aqi: 42, pm25: 11, pm10: 28, o3: 22, no2: 11, co: 0.4 },
];

export interface HourlyPoint {
  hour: string;
  aqi: number;
}

export const HOURLY: HourlyPoint[] = [
  { hour: "06.00", aqi: 48 },
  { hour: "08.00", aqi: 62 },
  { hour: "10.00", aqi: 70 },
  { hour: "12.00", aqi: 84 },
  { hour: "14.00", aqi: 95 },
  { hour: "16.00", aqi: 88 },
  { hour: "18.00", aqi: 76 },
  { hour: "20.00", aqi: 64 },
];

export interface ForecastDay {
  day: string;
  date: string;
  aqi: number;
}

export const FORECAST: ForecastDay[] = [
  { day: "Kam", date: "25 Sep", aqi: 72 },
  { day: "Jum", date: "26 Sep", aqi: 112 },
  { day: "Sab", date: "27 Sep", aqi: 95 },
  { day: "Min", date: "28 Sep", aqi: 60 },
  { day: "Sen", date: "29 Sep", aqi: 54 },
  { day: "Sel", date: "30 Sep", aqi: 85 },
  { day: "Rab", date: "01 Okt", aqi: 48 },
];

export interface HealthTip {
  title: string;
  body: string;
  icon: "mask" | "droplet" | "leaf" | "sunrise" | "wind";
}

export const HEALTH_TIPS: HealthTip[] = [
  {
    title: "Pakai Masker N95",
    body: "Masker N95 atau KN95 menyaring partikel halus (PM2.5) saat AQI di atas 100.",
    icon: "mask",
  },
  {
    title: "Jaga Udara di Dalam Ruangan",
    body: "Tutup jendela dan gunakan pembersih udara dengan filter HEPA.",
    icon: "wind",
  },
  {
    title: "Cukupi Minum",
    body: "Minum 8 gelas air atau lebih agar tubuh lebih kuat menghadapi polutan.",
    icon: "droplet",
  },
  {
    title: "Tambah Tanaman Hias",
    body: "Tanaman seperti lili paris dan peace lily membantu menyaring udara secara alami.",
    icon: "leaf",
  },
  {
    title: "Pilih Waktu yang Tepat",
    body: "Pagi hari (05.00–08.00) biasanya punya kualitas udara terbaik.",
    icon: "sunrise",
  },
];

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
    title: "Polusi Tinggi Diperkirakan — Bekasi",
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

export const HEALTH_CONDITIONS = [
  { id: "none", label: "Tidak ada" },
  { id: "asthma", label: "Asma" },
  { id: "heart", label: "Penyakit jantung" },
  { id: "elderly", label: "Lansia (65+)" },
  { id: "children", label: "Anak-anak" },
  { id: "respiratory", label: "Gangguan pernapasan" },
] as const;

export const THRESHOLD_OPTIONS = [
  { id: "moderate", label: "Sedang", range: "51–100", aqi: 75 },
  { id: "sensitive", label: "Tidak Sehat bagi Kelompok Sensitif", range: "101–150", aqi: 125 },
  { id: "unhealthy", label: "Tidak Sehat", range: "151+", aqi: 175 },
] as const;
