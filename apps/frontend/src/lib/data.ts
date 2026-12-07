import type { HealthCondition, Profile } from "@atmoguard/shared";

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
