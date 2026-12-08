import { categoryForAqi, type WeeklyReportResponse } from "@atmoguard/shared";
import { getAqiHistoryRepo } from "../db/aqiRepo";
import { countCheckinsSince } from "./checkinService";

const DAY_MS = 24 * 60 * 60 * 1000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const DISCLAIMER =
  "Laporan ini bersifat informatif dan bukan alat diagnosis medis. Konsultasikan ke tenaga kesehatan bila mengalami gejala berat.";

/** "YYYY-MM-DD" menurut WIB. */
function wibDate(time: number): string {
  return new Date(time + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Laporan tujuh hari WIB terakhir (termasuk hari ini) untuk satu kota: rata-rata AQI per jam,
 * hari dengan AQI tertinggi, dan jumlah catatan gejala pengguna. Tanpa bacaan, angka udaranya `null`.
 */
export async function weeklyReport(
  clerkUserId: string,
  locationId: number,
  now = Date.now(),
): Promise<WeeklyReportResponse> {
  const from = wibDate(now - 6 * DAY_MS);
  const to = wibDate(now);
  const sinceMs = Date.parse(`${from}T00:00:00+07:00`);

  // Jam sejak 00.00 WIB enam hari lalu, paling banyak 168.
  const hours = Math.ceil((now - sinceMs) / 3_600_000);
  const [history, checkinCount] = await Promise.all([
    getAqiHistoryRepo(locationId, hours),
    countCheckinsSince(clerkUserId, new Date(sinceMs).toISOString()),
  ]);
  const points = history.filter((p) => {
    const at = Date.parse(p.at);
    return at >= sinceMs && at <= now;
  });

  let worstDay: WeeklyReportResponse["worstDay"] = null;
  for (const p of points) {
    if (!worstDay || p.aqi > worstDay.aqi) {
      worstDay = { date: wibDate(Date.parse(p.at)), aqi: p.aqi, category: categoryForAqi(p.aqi) };
    }
  }

  return {
    locationId,
    from,
    to,
    generatedAt: new Date(now).toISOString(),
    averageAqi: points.length > 0 ? Math.round(points.reduce((sum, p) => sum + p.aqi, 0) / points.length) : null,
    worstDay,
    checkinCount,
    disclaimer: DISCLAIMER,
  };
}
