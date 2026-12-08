import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";

/** Satelit VIIRS dari NASA FIRMS (data hampir real-time, sekitar 3 jam setelah lintasan). */
export const FIRMS_SOURCES = ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT"] as const;
// Kotak seluruh Indonesia: barat, selatan, timur, utara.
const INDONESIA_BBOX = "94,-11,142,6";
const KEEP_DAYS = 7;
const INSERT_CHUNK = 1000;

export interface Hotspot {
  detectedAt: string;
  lat: number;
  lon: number;
  frp: number | null;
  confidence: string | null;
  satellite: string;
}

export interface FirmsRunSummary {
  ranAt: string;
  fetched: number;
  stored: number;
  errors: string[];
}

const CONFIDENCE: Record<string, string> = { l: "low", n: "nominal", h: "high" };

export function buildFirmsUrl(mapKey: string, source: string): string {
  return `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(mapKey)}/${source}/${INDONESIA_BBOX}/1`;
}

/** CSV FIRMS ke titik api. Baris yang tidak lengkap dilewati, bukan diisi tebakan. */
export function parseFirmsCsv(csv: string, satellite: string): Hotspot[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = (lines.shift() ?? "").split(",");
  // Tanpa kolom ini, isinya bukan data titik api (misalnya pesan "Invalid MAP_KEY").
  if (!header.includes("latitude") || !header.includes("acq_date")) {
    throw new Error(`FIRMS ${satellite} tidak mengirim CSV titik api: ${header.join(",").slice(0, 80)}`);
  }
  const col = (name: string) => header.indexOf(name);
  const [iLat, iLon, iDate, iTime, iFrp, iConf] = ["latitude", "longitude", "acq_date", "acq_time", "frp", "confidence"].map(col);

  const out: Hotspot[] = [];
  for (const line of lines) {
    const f = line.split(",");
    const lat = Number(f[iLat!]);
    const lon = Number(f[iLon!]);
    // acq_time berformat HHMM dalam UTC, kadang tanpa nol di depan.
    const hhmm = (f[iTime!] ?? "").padStart(4, "0");
    const detectedAt = new Date(`${f[iDate!]}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Number.isNaN(detectedAt.getTime())) continue;
    const frp = Number(f[iFrp!]);
    const conf = f[iConf!]?.trim() ?? "";
    out.push({
      detectedAt: detectedAt.toISOString(),
      lat,
      lon,
      frp: f[iFrp!] && Number.isFinite(frp) ? frp : null,
      confidence: CONFIDENCE[conf] ?? (conf || null),
      satellite,
    });
  }
  return out;
}

/**
 * Ganti titik api satu satelit mulai dari deteksi paling awal yang baru diambil, lalu buang yang lebih tua dari 7 hari.
 * FIRMS selalu mengirim ulang satu hari penuh, jadi hapus-lalu-isi membuat cron yang jalan dua kali tidak menggandakan baris.
 */
async function saveHotspots(satellite: string, hotspots: Hotspot[], now: number) {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();

  if (hotspots.length > 0) {
    const since = hotspots.map((h) => h.detectedAt).reduce((a, b) => (a < b ? a : b));
    const { error: deleteError } = await supabase
      .from("fire_hotspots")
      .delete()
      .eq("satellite", satellite)
      .gte("detected_at", since);
    if (deleteError) throw new Error(`Gagal mengganti titik api ${satellite}: ${deleteError.message}`);

    for (let i = 0; i < hotspots.length; i += INSERT_CHUNK) {
      const { error } = await supabase.from("fire_hotspots").insert(
        hotspots.slice(i, i + INSERT_CHUNK).map((h) => ({
          detected_at: h.detectedAt,
          geom: `SRID=4326;POINT(${h.lon} ${h.lat})`,
          frp: h.frp,
          confidence: h.confidence,
          satellite: h.satellite,
        })),
      );
      if (error) throw new Error(`Gagal menyimpan titik api ${satellite}: ${error.message}`);
    }
  }

  const cutoff = new Date(now - KEEP_DAYS * 24 * 3600 * 1000).toISOString();
  const { error: pruneError } = await supabase.from("fire_hotspots").delete().lt("detected_at", cutoff);
  if (pruneError) throw new Error(`Gagal menghapus titik api lama: ${pruneError.message}`);
}

/** Ambil titik api 24 jam terakhir di Indonesia dari setiap satelit. Satu satelit gagal tidak menghentikan yang lain. */
export async function ingestFirms(
  mapKey: string,
  fetchFn: typeof fetch = fetch,
  now = Date.now(),
): Promise<FirmsRunSummary> {
  let fetched = 0;
  let stored = 0;
  const errors: string[] = [];

  for (const source of FIRMS_SOURCES) {
    try {
      const res = await fetchFn(buildFirmsUrl(mapKey, source), { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`FIRMS HTTP ${res.status} untuk ${source}`);
      const hotspots = parseFirmsCsv(await res.text(), source);
      fetched += hotspots.length;
      await saveHotspots(source, hotspots, now);
      if (isSupabaseConfigured()) stored += hotspots.length;
    } catch (err) {
      // Pesan error tidak memuat URL, supaya MAP_KEY tidak ikut tercatat di log.
      errors.push((err as Error).message);
    }
  }

  if (errors.length > 0) console.warn("[firms] gagal:", errors.join(" | "));
  return { ranAt: new Date(now).toISOString(), fetched, stored, errors };
}
