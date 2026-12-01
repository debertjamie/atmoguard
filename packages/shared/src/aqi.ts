export type AqiCategory =
  | "good"
  | "moderate"
  | "sensitive"
  | "unhealthy"
  | "hazardous";

export type IspuCategory =
  | "baik"
  | "sedang"
  | "tidak_sehat"
  | "sangat_tidak_sehat"
  | "berbahaya";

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
    range: "0–50",
    advice: "Air quality is satisfactory. Enjoy your usual outdoor activities.",
  },
  moderate: {
    label: "Moderate",
    shortLabel: "Moderate",
    color: "#FBC500",
    soft: "#FEF9E7",
    range: "51–100",
    advice:
      "Slightly reduced air quality. Unusually sensitive people should take care.",
  },
  sensitive: {
    label: "Unhealthy for Sensitive Groups",
    shortLabel: "Sensitive",
    color: "#FF5C00",
    soft: "#FFF0E8",
    range: "101–150",
    advice: "Sensitive individuals affected. Limit prolonged outdoor exertion.",
  },
  unhealthy: {
    label: "Unhealthy",
    shortLabel: "Unhealthy",
    color: "#B22222",
    soft: "#FDECEA",
    range: "151–200",
    advice:
      "Everyone may feel effects. Reduce outdoor activity and wear a mask.",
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

const ISPU_LABELS: Record<IspuCategory, string> = {
  baik: "Baik",
  sedang: "Sedang",
  tidak_sehat: "Tidak Sehat",
  sangat_tidak_sehat: "Sangat Tidak Sehat",
  berbahaya: "Berbahaya",
};

interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

function interpolateIndex(conc: number, breakpoints: Breakpoint[]): number {
  if (conc <= 0) return 0;
  for (const bp of breakpoints) {
    if (conc <= bp.cHigh) {
      const ratio = (conc - bp.cLow) / (bp.cHigh - bp.cLow);
      return Math.round(ratio * (bp.iHigh - bp.iLow) + bp.iLow);
    }
  }
  const last = breakpoints[breakpoints.length - 1];
  const ratio = (conc - last.cLow) / (last.cHigh - last.cLow);
  return Math.round(ratio * (last.iHigh - last.iLow) + last.iLow);
}

const PM25_US_AQI_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 9.0, iLow: 0, iHigh: 50 },
  { cLow: 9.1, cHigh: 35.4, iLow: 51, iHigh: 100 },
  { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150 },
  { cLow: 55.5, cHigh: 125.4, iLow: 151, iHigh: 200 },
  { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300 },
  { cLow: 225.5, cHigh: 325.4, iLow: 301, iHigh: 500 },
];

// PermenLHK No. P.14/MENLHK/SETJEN/KUM.1/7/2020 (PM2.5 24-hour breakpoints)
const PM25_ISPU_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 15.5, iLow: 0, iHigh: 50 },
  { cLow: 15.6, cHigh: 55.4, iLow: 51, iHigh: 100 },
  { cLow: 55.5, cHigh: 150.4, iLow: 101, iHigh: 200 },
  { cLow: 150.5, cHigh: 250.4, iLow: 201, iHigh: 300 },
  { cLow: 250.5, cHigh: 500.0, iLow: 301, iHigh: 500 },
];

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

export function categoryForIspu(ispu: number): IspuCategory {
  if (ispu <= 50) return "baik";
  if (ispu <= 100) return "sedang";
  if (ispu <= 200) return "tidak_sehat";
  if (ispu <= 300) return "sangat_tidak_sehat";
  return "berbahaya";
}

export function ispuLabel(category: IspuCategory): string {
  return ISPU_LABELS[category];
}

export function calculateUsAqiFromPm25(pm25: number): number {
  const truncated = Math.floor(pm25 * 10) / 10;
  return interpolateIndex(truncated, PM25_US_AQI_BREAKPOINTS);
}

export function calculateIspuFromPm25(pm25: number): number {
  const truncated = Math.floor(pm25 * 10) / 10;
  return interpolateIndex(truncated, PM25_ISPU_BREAKPOINTS);
}
