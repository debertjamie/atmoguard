export const AQI_CATEGORIES = ["good", "moderate", "sensitive", "unhealthy", "hazardous"] as const;
export type AqiCategory = (typeof AQI_CATEGORIES)[number];

export interface AqiInfo {
  category: AqiCategory;
  label: string;
  shortLabel: string;
  color: string;
  soft: string;
  range: string;
  advice: string;
}

const AQI_SCALE: Record<AqiCategory, Omit<AqiInfo, "category">> = {
  good: {
    label: "Good",
    shortLabel: "Good",
    color: "#00E6B1",
    soft: "#E6FBF7",
    range: "0-50",
    advice: "Air quality is satisfactory. Enjoy your usual outdoor activities.",
  },
  moderate: {
    label: "Moderate",
    shortLabel: "Moderate",
    color: "#FBC500",
    soft: "#FEF9E7",
    range: "51-100",
    advice: "Slightly reduced air quality. Unusually sensitive people should take care.",
  },
  sensitive: {
    label: "Unhealthy for Sensitive Groups",
    shortLabel: "Sensitive",
    color: "#FF5C00",
    soft: "#FFF0E8",
    range: "101-150",
    advice: "Sensitive individuals affected. Limit prolonged outdoor exertion.",
  },
  unhealthy: {
    label: "Unhealthy",
    shortLabel: "Unhealthy",
    color: "#B22222",
    soft: "#FDECEA",
    range: "151-200",
    advice: "Everyone may feel effects. Reduce outdoor activity and wear a mask.",
  },
  hazardous: {
    label: "Hazardous",
    shortLabel: "Hazardous",
    color: "#52215A",
    soft: "#F3EAF5",
    range: "201+",
    advice: "Health emergency level. Stay indoors with purified air.",
  },
};

export function categoryForAqi(aqi: number): AqiCategory {
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "moderate";
  if (aqi <= 150) return "sensitive";
  if (aqi <= 200) return "unhealthy";
  return "hazardous";
}

export function aqiInfo(aqi: number): AqiInfo {
  const category = categoryForAqi(aqi);
  return { category, ...AQI_SCALE[category] };
}

export function aqiColor(aqi: number): string {
  return AQI_SCALE[categoryForAqi(aqi)].color;
}

export function aqiSoft(aqi: number): string {
  return AQI_SCALE[categoryForAqi(aqi)].soft;
}

export function aqiLabel(aqi: number): string {
  return AQI_SCALE[categoryForAqi(aqi)].label;
}

export const ISPU_CATEGORIES = ["baik", "sedang", "tidak_sehat", "sangat_tidak_sehat", "berbahaya"] as const;
export type IspuCategory = (typeof ISPU_CATEGORIES)[number];

export interface IspuInfo {
  category: IspuCategory;
  label: string;
  range: string;
}

const ISPU_SCALE: Record<IspuCategory, Omit<IspuInfo, "category">> = {
  baik: { label: "Baik", range: "0-50" },
  sedang: { label: "Sedang", range: "51-100" },
  tidak_sehat: { label: "Tidak Sehat", range: "101-200" },
  sangat_tidak_sehat: { label: "Sangat Tidak Sehat", range: "201-300" },
  berbahaya: { label: "Berbahaya", range: "301+" },
};

export function categoryForIspu(ispu: number): IspuCategory {
  if (ispu <= 50) return "baik";
  if (ispu <= 100) return "sedang";
  if (ispu <= 200) return "tidak_sehat";
  if (ispu <= 300) return "sangat_tidak_sehat";
  return "berbahaya";
}

export function ispuInfo(ispu: number): IspuInfo {
  const category = categoryForIspu(ispu);
  return { category, ...ISPU_SCALE[category] };
}
