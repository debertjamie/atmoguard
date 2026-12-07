/**
 * API tiruan untuk pengembangan tanpa backend (aktif bila NEXT_PUBLIC_API_URL kosong).
 * Semua respons tetap divalidasi skema kontrak di lib/api.ts, jadi data di sini harus sesuai kontrak.
 */
import {
  calculateIspuFromPm25,
  categoryForAqi,
  categoryForIspu,
  fixtures,
  ProfileSchema,
  type AqiReading,
  type CitizenReport,
  type CreateReportBody,
  type Shelter,
  type ShelterBody,
  type EndpointName,
  type FamilyMember,
  type FamilyMemberBody,
  type Favorite,
  MAX_FAMILY_MEMBERS,
  type Location,
  type PlanResponse,
  type Profile,
  type RecommendationResponse,
  type UpdateFamilyMemberBody,
  type UpdateProfileBody,
} from "@atmoguard/shared";
import { ApiRequestError } from "./apiError";
import { wibDate } from "./format";

type Args = {
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
};

const LATENCY_MS = 250;
const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS));

export const MOCK_LOCATIONS: Location[] = [
  ...fixtures.fixtureLocations,
  { id: 4, slug: "depok", name: "Depok", province: "Jawa Barat", lat: -6.4025, lon: 106.7942 },
  { id: 5, slug: "bogor", name: "Bogor", province: "Jawa Barat", lat: -6.595, lon: 106.8166 },
  { id: 6, slug: "palangkaraya", name: "Palangkaraya", province: "Kalimantan Tengah", lat: -2.2136, lon: 113.9108 },
  { id: 7, slug: "pekanbaru", name: "Pekanbaru", province: "Riau", lat: 0.5071, lon: 101.4478 },
  { id: 8, slug: "yogyakarta", name: "Yogyakarta", province: "DI Yogyakarta", lat: -7.7956, lon: 110.3695 },
];

const BASE_AQI: Record<number, number> = { 1: 70, 2: 95, 3: 112, 4: 60, 5: 42, 6: 158, 7: 135, 8: 55 };
const HOUR = 3_600_000;

function findLocation(id: number): Location {
  const loc = MOCK_LOCATIONS.find((l) => l.id === id);
  if (!loc) throw new ApiRequestError(404, "NOT_FOUND", "Lokasi tidak ditemukan");
  return loc;
}

/** Variasi per jam dan per hari yang deterministik: puncak siang, terendah dini hari. */
function aqiAt(locationId: number, time: number): number {
  const base = BASE_AQI[locationId] ?? 80;
  const hour = new Date(time).getUTCHours() + 7; // WIB
  const wave = Math.sin(((hour - 8) / 24) * 2 * Math.PI);
  const day = [1, 0.8, 0.7, 1.1, 1.3, 1.2, 0.9][Math.floor((time + 7 * HOUR) / (24 * HOUR)) % 7]!;
  return Math.max(5, Math.round(base * day * (1 + 0.25 * wave)));
}

function startOfHour(time = Date.now()) {
  return Math.floor(time / HOUR) * HOUR;
}

function iso(time: number) {
  return new Date(time).toISOString();
}

function reading(locationId: number): AqiReading {
  const at = startOfHour();
  const aqi = aqiAt(locationId, at);
  const pm25 = Math.round(aqi * 0.35 * 10) / 10;
  const ispu = calculateIspuFromPm25(pm25);
  return {
    locationId,
    observedAt: iso(at),
    aqi,
    category: categoryForAqi(aqi),
    ispu,
    ispuCategory: categoryForIspu(ispu),
    dominantPollutant: "pm25",
    pollutants: {
      pm25,
      pm10: Math.round(aqi * 0.7),
      o3: Math.round(30 + aqi * 0.3),
      no2: Math.round(15 + aqi * 0.2),
      so2: null,
      co: Math.round(400 + aqi * 4),
    },
    source: "open-meteo",
    stale: false,
  };
}

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Jam aktivitas (WIB); statusnya dihitung dari AQI tiruan pada jam tersebut. */
const ACTIVITIES = [
  { activity: "lari_pagi", start: "05:00", end: "07:30" },
  { activity: "antar_sekolah", start: "06:30", end: "07:30" },
  { activity: "buka_jendela", start: "14:00", end: "16:00" },
];

function plan(locationId: number): PlanResponse {
  findLocation(locationId);
  const date = wibDate(Date.now());
  return {
    locationId,
    date,
    windows: ACTIVITIES.map(({ activity, start, end }) => {
      const startAt = Date.parse(`${date}T${start}:00+07:00`);
      const endAt = Date.parse(`${date}T${end}:00+07:00`);
      const aqi = Math.max(aqiAt(locationId, startAt), aqiAt(locationId, endAt));
      const [status, advice] =
        aqi <= 100
          ? (["safe", "Kualitas udara aman di jam ini."] as const)
          : aqi <= 150
            ? (["caution", "Kelompok sensitif sebaiknya mengurangi durasinya."] as const)
            : (["avoid", "Udara tidak sehat di jam ini."] as const);
      return { activity, startAt: iso(startAt), endAt: iso(endAt), status, advice };
    }),
  };
}

const TIPS = {
  sunrise: { title: "Pilih waktu yang tepat", body: "Pagi hari (05.00–08.00) biasanya kualitas udaranya paling baik.", icon: "sunrise" },
  droplet: { title: "Cukupi minum", body: "Minum 8 gelas air atau lebih agar tubuh lebih kuat menghadapi polutan.", icon: "droplet" },
  mask: { title: "Pakai masker N95", body: "Masker N95 atau KN95 menyaring partikel halus (PM2.5) saat AQI di atas 100.", icon: "mask" },
  wind: { title: "Jaga udara di dalam ruangan", body: "Tutup jendela dan gunakan pembersih udara dengan filter HEPA.", icon: "wind" },
  leaf: { title: "Tambah tanaman hias", body: "Tanaman seperti lili paris membantu menyaring udara secara alami.", icon: "leaf" },
} as const satisfies Record<string, RecommendationResponse["tips"][number]>;

function recommendation(locationId: number): RecommendationResponse {
  const { aqi, category } = reading(locationId);
  const byCategory = {
    good: { activity: "Udara baik. Aman untuk olahraga dan aktivitas di luar ruangan.", mask: null, tips: [TIPS.sunrise, TIPS.droplet] },
    moderate: { activity: "Aktivitas ringan di luar masih aman. Kurangi olahraga berat jika kamu sensitif.", mask: null, tips: [TIPS.sunrise, TIPS.droplet, TIPS.leaf] },
    sensitive: { activity: "Kelompok sensitif sebaiknya membatasi aktivitas berat di luar ruangan.", mask: "Pakai masker N95 jika kamu punya asma atau gangguan pernapasan.", tips: [TIPS.mask, TIPS.wind, TIPS.droplet] },
    unhealthy: { activity: "Kurangi aktivitas di luar ruangan, terutama olahraga.", mask: "Pakai masker N95 saat keluar rumah.", tips: [TIPS.mask, TIPS.wind, TIPS.droplet] },
    hazardous: { activity: "Tetap di dalam ruangan dan tutup jendela.", mask: "Pakai masker N95 bila terpaksa keluar.", tips: [TIPS.wind, TIPS.mask] },
  }[category];
  return { locationId, aqi, category, ...byCategory, tips: [...byCategory.tips], source: "rules" };
}

// --- Status pengguna tiruan (disimpan di localStorage agar bertahan saat reload) ---

const STORE_KEY = "atmoguard.mock.user";

interface MockUser {
  profile: Profile;
  favoriteIds: number[];
  checkins?: number;
  family?: (FamilyMemberBody & { id: number })[];
}

function readUser(): MockUser | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw) as MockUser;
    ProfileSchema.parse(user.profile); // Data lama yang tidak valid dianggap belum masuk.
    return user;
  } catch {
    return null;
  }
}

function writeUser(user: MockUser | null) {
  try {
    if (user) localStorage.setItem(STORE_KEY, JSON.stringify(user));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    // Penyimpanan tidak tersedia (mode privat); status hanya bertahan di memori tab.
  }
  memoryUser = user;
}

let memoryUser: MockUser | null = null;

function requireUser(): MockUser {
  const user = memoryUser ?? readUser();
  if (!user) throw new ApiRequestError(401, "UNAUTHORIZED", "Belum masuk");
  memoryUser = user;
  return user;
}

/** Dipanggil oleh sesi tiruan saat masuk/daftar. */
export function mockSignIn(displayName: string, email: string, isNewUser: boolean) {
  const existing = readUser();
  if (!isNewUser && existing?.profile.email === email) return;
  writeUser({
    profile: {
      ...fixtures.fixtureProfile,
      displayName,
      email,
      conditions: isNewUser ? ["none"] : fixtures.fixtureProfile.conditions,
      onboarded: !isNewUser,
      createdAt: new Date().toISOString(),
    },
    favoriteIds: [2, 3],
  });
}

export function mockSignOut() {
  writeUser(null);
}

export function mockCurrentUser(): Pick<Profile, "displayName" | "email"> | null {
  const user = memoryUser ?? readUser();
  return user ? { displayName: user.profile.displayName, email: user.profile.email } : null;
}

function favorite(locationId: number): Favorite {
  const r = reading(locationId);
  return {
    id: 100 + locationId,
    location: findLocation(locationId),
    current: { aqi: r.aqi, category: r.category, observedAt: r.observedAt, stale: r.stale },
  };
}

const id = (args: Args, key: string) => Number(args.params?.[key]);

function familyMember({ locationId, ...rest }: FamilyMemberBody & { id: number }): FamilyMember {
  const f = favorite(locationId);
  return { ...rest, location: f.location, current: f.current };
}

function ownFamilyMember(user: MockUser, memberId: number) {
  const member = user.family?.find((m) => m.id === memberId);
  if (!member) throw new ApiRequestError(404, "NOT_FOUND", "Anggota keluarga tidak ditemukan");
  return member;
}

/** Satu sekolah untuk setiap status: /sekolah/1 sampai /sekolah/4. */
const SCHOOLS = [
  fixtures.fixtureSchoolStatus,
  {
    schoolName: "SDN 2 Bogor",
    status: "boleh",
    reason: "Udara diperkirakan baik sampai jam pulang. Olahraga di lapangan bisa seperti biasa.",
    aqi: 42,
  },
  {
    schoolName: "SMPN 3 Pekanbaru",
    status: "pindah_ke_dalam",
    reason: "Udara diperkirakan tidak sehat selama jam sekolah. Olahraga dan upacara dilakukan di dalam ruangan.",
    aqi: 165,
  },
  {
    schoolName: "SDN 4 Palangkaraya",
    status: "pindah_ke_dalam",
    reason: "Asap pekat diperkirakan bertahan sepanjang hari.",
    aqi: 245,
  },
];

type Handler = (args: Args) => unknown;

const handlers: Record<EndpointName, Handler> = {
  health: () => ({ status: "ok", timestamp: iso(Date.now()) }),

  searchLocations: ({ query }) => {
    const q = String(query?.q ?? "").trim().toLowerCase();
    const limit = Number(query?.limit ?? 8);
    return {
      results: MOCK_LOCATIONS.filter(
        (l) => l.name.toLowerCase().includes(q) || l.province.toLowerCase().includes(q),
      ).slice(0, limit),
    };
  },

  currentAqi: ({ query }) => {
    const here = { lat: Number(query?.lat), lon: Number(query?.lon) };
    const [nearest] = MOCK_LOCATIONS.map((l) => ({ l, d: haversineKm(here, l) })).sort((a, b) => a.d - b.d);
    return { location: nearest!.l, distanceKm: nearest!.d, reading: reading(nearest!.l.id) };
  },

  locationAqi: (args) => ({ location: findLocation(id(args, "id")), reading: reading(id(args, "id")) }),

  aqiHistory: (args) => {
    const locationId = id(args, "id");
    findLocation(locationId);
    const hours = Number(args.query?.hours ?? 24);
    const now = startOfHour();
    return {
      locationId,
      points: Array.from({ length: hours }, (_, i) => {
        const at = now - (hours - 1 - i) * HOUR;
        const aqi = aqiAt(locationId, at);
        return { at: iso(at), aqi, pm25: Math.round(aqi * 0.35 * 10) / 10 };
      }),
    };
  },

  forecast: (args) => {
    const locationId = id(args, "locationId");
    findLocation(locationId);
    const now = startOfHour();
    const base = BASE_AQI[locationId] ?? 80;
    const dayFactor = [1.15, 1.35, 1.1, 0.85, 0.8, 1.05, 0.7];
    return {
      locationId,
      issuedAt: iso(now),
      modelVersion: "cams",
      hourly: Array.from({ length: 24 }, (_, i) => {
        const aqi = aqiAt(locationId, now + (i + 1) * HOUR);
        return { at: iso(now + (i + 1) * HOUR), aqi, category: categoryForAqi(aqi) };
      }),
      daily: dayFactor.map((f, i) => {
        const aqiMax = Math.round(base * f);
        return { date: wibDate(now + i * 24 * HOUR), aqiMax, category: categoryForAqi(aqiMax) };
      }),
    };
  },

  recommendation: (args) => {
    findLocation(id(args, "locationId"));
    return recommendation(id(args, "locationId"));
  },

  getProfile: () => requireUser().profile,

  updateProfile: ({ body }) => {
    const user = requireUser();
    const patch = body as UpdateProfileBody;
    const profile: Profile = {
      ...user.profile,
      ...(patch.conditions ? { conditions: patch.conditions } : {}),
      ...(patch.threshold ? { threshold: patch.threshold } : {}),
      ...(patch.onboarded ? { onboarded: true } : {}),
      prefs: { ...user.profile.prefs, ...patch.prefs },
    };
    writeUser({ ...user, profile });
    return profile;
  },

  listFavorites: () => ({ favorites: requireUser().favoriteIds.map(favorite) }),

  addFavorite: ({ body }) => {
    const user = requireUser();
    const { locationId } = body as { locationId: number };
    findLocation(locationId);
    if (user.favoriteIds.includes(locationId)) {
      throw new ApiRequestError(409, "CONFLICT", "Lokasi sudah ada di favorit");
    }
    if (user.favoriteIds.length >= 10) {
      throw new ApiRequestError(400, "BAD_REQUEST", "Maksimal 10 lokasi favorit");
    }
    writeUser({ ...user, favoriteIds: [...user.favoriteIds, locationId] });
    return favorite(locationId);
  },

  removeFavorite: (args) => {
    const user = requireUser();
    const locationId = id(args, "locationId");
    if (!user.favoriteIds.includes(locationId)) {
      throw new ApiRequestError(404, "NOT_FOUND", "Lokasi tidak ada di daftar favorit");
    }
    writeUser({ ...user, favoriteIds: user.favoriteIds.filter((f) => f !== locationId) });
    return undefined;
  },

  listFamily: () => ({ members: (requireUser().family ?? []).map(familyMember) }),

  addFamilyMember: ({ body }) => {
    const user = requireUser();
    const input = body as FamilyMemberBody;
    const family = user.family ?? [];
    if (family.length >= MAX_FAMILY_MEMBERS) {
      throw new ApiRequestError(400, "BAD_REQUEST", `Maksimal ${MAX_FAMILY_MEMBERS} anggota keluarga`);
    }
    findLocation(input.locationId);
    const member = { ...input, id: Math.max(0, ...family.map((m) => m.id)) + 1 };
    writeUser({ ...user, family: [...family, member] });
    return familyMember(member);
  },

  updateFamilyMember: (args) => {
    const user = requireUser();
    const patch = args.body as UpdateFamilyMemberBody;
    const updated = { ...ownFamilyMember(user, id(args, "id")), ...patch };
    findLocation(updated.locationId);
    writeUser({ ...user, family: user.family!.map((m) => (m.id === updated.id ? updated : m)) });
    return familyMember(updated);
  },

  removeFamilyMember: (args) => {
    const user = requireUser();
    const memberId = ownFamilyMember(user, id(args, "id")).id;
    writeUser({ ...user, family: user.family!.filter((m) => m.id !== memberId) });
    return undefined;
  },

  // Mock hanya menghitung catatan gejala dan tidak mencatat pemilik laporan, jadi keduanya kosong.
  exportMe: () => {
    const user = requireUser();
    return {
      exportedAt: iso(Date.now()),
      profile: user.profile,
      favorites: user.favoriteIds.map(favorite),
      family: (user.family ?? []).map(familyMember),
      checkins: [],
      reports: [],
    };
  },

  deleteMe: () => {
    requireUser();
    mockSignOut();
    return { deleted: true as const, deletedAt: iso(Date.now()) };
  },

  // Hanya kota dengan udara terburuk yang punya titik api, supaya keadaan kosong juga bisa dilihat.
  haze: ({ query }) => {
    const here = { lat: Number(query?.lat), lon: Number(query?.lon) };
    const smoky = MOCK_LOCATIONS.some((l) => BASE_AQI[l.id]! > 130 && haversineKm(here, l) < 25);
    const hotspots = [
      { lat: here.lat - 0.44, lon: here.lon + 0.34 },
      { lat: here.lat + 0.3, lon: here.lon + 0.95 },
    ];
    return {
      ...here,
      events: (smoky ? hotspots : []).map((hotspot, i) => ({
        ...fixtures.fixtureHaze.events[0]!,
        id: i + 1,
        hotspot,
        distanceKm: haversineKm(here, hotspot),
        etaAt: iso(startOfHour() + (9 + i * 6) * HOUR),
        confidence: i === 0 ? "medium" : "low",
      })),
    };
  },

  plan: (args) => plan(id(args, "locationId")),

  createCheckin: ({ body }) => {
    const user = requireUser();
    writeUser({ ...user, checkins: (user.checkins ?? 0) + 1 });
    const input = body as { locationId: number; symptoms: string[]; inhalerUsed?: boolean };
    return {
      id: Date.now() % 1_000_000,
      locationId: input.locationId,
      checkedAt: iso(Date.now()),
      symptoms: input.symptoms,
      inhalerUsed: input.inhalerUsed ?? false,
      exposurePm2524h: reading(input.locationId).pollutants.pm25,
    };
  },

  personalThreshold: () => {
    return { ...fixtures.fixturePersonalThreshold, nSamples: requireUser().checkins ?? 0 };
  },

  schoolStatus: (args) => {
    const school = SCHOOLS[id(args, "id") - 1];
    if (!school) throw new ApiRequestError(404, "NOT_FOUND", "Sekolah tidak ditemukan");
    const slot = (new Date().getUTCHours() + 7) % 24 < 11 ? "pagi" : "siang"; // WIB
    return { ...school, schoolId: id(args, "id"), forDate: wibDate(Date.now()), slot };
  },

  pushSubscriptions: ({ body }) => {
    requireUser();
    return { saved: true, endpoint: (body as { endpoint: string }).endpoint };
  },

  deletePushSubscription: () => {
    requireUser();
  },

  // Kunci publik contoh (pasangan privatnya tidak disimpan): browser bisa berlangganan, tetapi tidak ada yang mengirim.
  pushPublicKey: () => ({
    publicKey: "BMmeXyoFezlRWQwCdkSxE9cS3jN3Mo5mq3cDH802jfXjXYD_LSF9cxxcHe0zGi9xUtDttncq0w-zRveCCi-TsQs",
  }),

  // Sama dengan backend: jam-jam sejak 00.00 WIB enam hari lalu. Mock tidak mencatat waktu check-in, jadi jumlahnya total.
  weeklyReport: ({ query }) => {
    const user = requireUser();
    const locationId = Number(query?.locationId);
    findLocation(locationId);
    const from = wibDate(Date.now() - 6 * 24 * HOUR);
    const hours: { at: number; aqi: number }[] = [];
    for (let at = Date.parse(`${from}T00:00:00+07:00`); at <= startOfHour(); at += HOUR) {
      hours.push({ at, aqi: aqiAt(locationId, at) });
    }
    const worst = hours.reduce((a, b) => (b.aqi > a.aqi ? b : a));
    return {
      locationId,
      from,
      to: wibDate(Date.now()),
      generatedAt: iso(Date.now()),
      averageAqi: Math.round(hours.reduce((sum, h) => sum + h.aqi, 0) / hours.length),
      worstDay: { date: wibDate(worst.at), aqi: worst.aqi, category: categoryForAqi(worst.aqi) },
      checkinCount: user.checkins ?? 0,
      disclaimer: "Laporan ini bersifat informatif dan bukan alat diagnosis medis.",
    };
  },

  realtimeNegotiate: () => ({ mode: "polling-fallback", pollIntervalSeconds: 300 }),

  // Dekat Jakarta memakai daftar yang dikelola di panel admin. Di kota lain, tempat contoh di sekitar titik yang diminta.
  listShelters: ({ query }) => {
    const here = { lat: Number(query?.lat), lon: Number(query?.lon) };
    const managed = readStore<Shelter>(SHELTER_KEY, seedShelters);
    const near = managed.filter((s) => haversineKm(here, s) < NEAR_KM);
    const list = near.length > 0 ? near : sampleShelters(here);
    return {
      shelters: list.map((s) => ({ ...s, distanceKm: haversineKm(here, s) })).sort((a, b) => a.distanceKm - b.distanceKm),
    };
  },

  createReport: ({ body }) => {
    requireUser();
    const { idempotencyKey: _, ...input } = body as CreateReportBody;
    const reports = readStore<CitizenReport>(REPORT_KEY, seedReports);
    const report: CitizenReport = { ...input, id: nextId(reports), reportedAt: iso(Date.now()), status: "pending" };
    writeStore(REPORT_KEY, [report, ...reports]);
    return report;
  },

  nearbyReports: ({ query }) => {
    const here = { lat: Number(query?.lat), lon: Number(query?.lon) };
    return {
      reports: readStore<CitizenReport>(REPORT_KEY, seedReports)
        .filter((r) => r.status === "verified" && Date.parse(r.reportedAt) > Date.now() - 24 * HOUR)
        .map((r) => ({ id: r.id, reportedAt: r.reportedAt, haze: r.haze, visibility: r.visibility, burningSmell: r.burningSmell, distanceKm: haversineKm(here, r) }))
        .filter((r) => r.distanceKm < NEAR_KM)
        .sort((a, b) => a.distanceKm - b.distanceKm),
    };
  },

  adminListReports: ({ query }) => {
    requireUser();
    const status = query?.status ?? "pending";
    return { reports: readStore<CitizenReport>(REPORT_KEY, seedReports).filter((r) => r.status === status) };
  },

  adminReviewReport: (args) => {
    requireUser();
    const { status } = args.body as { status: CitizenReport["status"] };
    return updateItem<CitizenReport>(REPORT_KEY, seedReports, id(args, "id"), { status });
  },

  adminSources: () => {
    requireUser();
    return { source: "open-meteo", cachedLocations: MOCK_LOCATIONS.length, lastRun: mockIngestRun };
  },

  adminIngest: () => {
    requireUser();
    mockIngestRun = { ranAt: iso(Date.now()), succeeded: MOCK_LOCATIONS.length, failed: 0, errors: [] };
    return mockIngestRun;
  },

  adminListShelters: () => {
    requireUser();
    return { shelters: readStore<Shelter>(SHELTER_KEY, seedShelters) };
  },

  adminCreateShelter: ({ body }) => {
    requireUser();
    const shelters = readStore<Shelter>(SHELTER_KEY, seedShelters);
    const shelter: Shelter = { ...(body as ShelterBody), id: nextId(shelters) };
    writeStore(SHELTER_KEY, [...shelters, shelter]);
    return shelter;
  },

  adminUpdateShelter: (args) => {
    requireUser();
    return updateItem<Shelter>(SHELTER_KEY, seedShelters, id(args, "id"), args.body as Partial<ShelterBody>);
  },

  adminDeleteShelter: (args) => {
    requireUser();
    const shelters = readStore<Shelter>(SHELTER_KEY, seedShelters);
    if (!shelters.some((s) => s.id === id(args, "id"))) throw new ApiRequestError(404, "NOT_FOUND", "Tempat tidak ditemukan");
    writeStore(SHELTER_KEY, shelters.filter((s) => s.id !== id(args, "id")));
  },
};

let mockIngestRun: { ranAt: string; succeeded: number; failed: number; errors: string[] } | null = null;

const NEAR_KM = 50;
const REPORT_KEY = "atmoguard.mock.reports";
const SHELTER_KEY = "atmoguard.mock.shelters";
/** Titik contoh untuk data yang dikelola admin (Jakarta Barat, sama dengan lokasi bawaan). */
const JAKARTA = { lat: -6.1674, lon: 106.7637 };

function readStore<T>(key: string, seed: () => T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T[];
  } catch {
    // Penyimpanan tidak tersedia; mulai dari data contoh.
  }
  const items = seed();
  writeStore(key, items);
  return items;
}

function writeStore<T>(key: string, items: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Perubahan hanya bertahan sampai halaman dimuat ulang.
  }
}

function nextId(items: { id: number }[]) {
  return Math.max(0, ...items.map((i) => i.id)) + 1;
}

function updateItem<T extends { id: number }>(key: string, seed: () => T[], itemId: number, patch: Partial<T>): T {
  const items = readStore(key, seed);
  const item = items.find((i) => i.id === itemId);
  if (!item) throw new ApiRequestError(404, "NOT_FOUND", "Data tidak ditemukan");
  const updated = { ...item, ...patch };
  writeStore(key, items.map((i) => (i.id === itemId ? updated : i)));
  return updated;
}

function sampleShelters(here: { lat: number; lon: number }): Shelter[] {
  return SHELTERS.map(({ dLat, dLon, ...s }, i) => ({ ...s, id: i + 1, lat: here.lat + dLat, lon: here.lon + dLon }));
}

function seedShelters() {
  return sampleShelters(JAKARTA);
}

function seedReports(): CitizenReport[] {
  const at = (hoursAgo: number) => iso(Date.now() - hoursAgo * HOUR);
  return [
    { id: 1, lat: JAKARTA.lat + 0.02, lon: JAKARTA.lon - 0.01, haze: "moderate", visibility: "reduced", burningSmell: true, note: "Bau sampah dibakar dari arah kali", reportedAt: at(1), status: "pending" },
    { id: 2, lat: JAKARTA.lat - 0.03, lon: JAKARTA.lon + 0.02, haze: "light", visibility: "normal", burningSmell: false, note: null, reportedAt: at(2), status: "pending" },
    { id: 3, lat: JAKARTA.lat + 0.01, lon: JAKARTA.lon + 0.03, haze: "moderate", visibility: "reduced", burningSmell: true, note: null, reportedAt: at(3), status: "verified" },
  ];
}

const SHELTERS = [
  { name: "Puskesmas Kecamatan", type: "clinic", dLat: 0.006, dLon: -0.004, hours: "24 jam", activeDuringHaze: true },
  { name: "Perpustakaan Daerah", type: "library", dLat: -0.011, dLon: 0.008, hours: "08.00-16.00", activeDuringHaze: true },
  { name: "Posko Asap Kelurahan", type: "shelter", dLat: 0.019, dLon: 0.014, hours: null, activeDuringHaze: true },
  { name: "Mal Kota", type: "mall", dLat: -0.024, dLon: -0.021, hours: "10.00-22.00", activeDuringHaze: false },
] as const;

export const mockHandlers = Object.fromEntries(
  Object.entries(handlers).map(([name, handler]) => [
    name,
    async (args: Args) => {
      await delay();
      return handler(args);
    },
  ]),
) as Record<EndpointName, (args: Args) => Promise<unknown>>;
