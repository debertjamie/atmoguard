import type { CitizenReport } from "@atmoguard/shared";

export const HAZE_LABEL: Record<CitizenReport["haze"], string> = {
  light: "Asap tipis",
  moderate: "Asap sedang",
  thick: "Asap tebal",
};

export const VISIBILITY_LABEL: Record<CitizenReport["visibility"], string> = {
  normal: "jarak pandang normal",
  reduced: "jarak pandang berkurang",
  very_low: "jarak pandang kurang dari 100 meter",
};

/** "Asap sedang, jarak pandang berkurang, tercium bau terbakar" */
export function describeReport(r: Pick<CitizenReport, "haze" | "visibility" | "burningSmell">) {
  return [HAZE_LABEL[r.haze], VISIBILITY_LABEL[r.visibility], r.burningSmell && "tercium bau terbakar"]
    .filter(Boolean)
    .join(", ");
}
