import type {
  CurrentAqiResponse,
  FavoritesResponse,
  ForecastResponse,
  HazeResponse,
  Location,
  LocationSearchResponse,
  PersonalThresholdResponse,
  PlanResponse,
  Profile,
  RecommendationResponse,
  SchoolStatusResponse,
} from "./schemas";

export const fixtureLocations: Location[] = [
  {
    id: 1,
    slug: "jakarta-barat",
    name: "Jakarta Barat",
    province: "DKI Jakarta",
    lat: -6.1674,
    lon: 106.7637,
  },
  {
    id: 2,
    slug: "tangerang",
    name: "Tangerang",
    province: "Banten",
    lat: -6.1783,
    lon: 106.6319,
  },
  {
    id: 3,
    slug: "bekasi",
    name: "Bekasi",
    province: "Jawa Barat",
    lat: -6.2383,
    lon: 106.9756,
  },
];

export const fixtureCurrentAqi: CurrentAqiResponse = {
  location: fixtureLocations[0]!,
  distanceKm: 2.4,
  reading: {
    locationId: 1,
    observedAt: "2026-12-01T03:00:00Z",
    aqi: 70,
    category: "moderate",
    ispu: 62,
    ispuCategory: "sedang",
    dominantPollutant: "pm25",
    pollutants: { pm25: 21, pm10: 48, o3: 63, no2: 34, so2: null, co: 687 },
    source: "open-meteo",
    stale: false,
  },
};

export const fixtureSearch: LocationSearchResponse = {
  results: fixtureLocations.filter((l) => l.name.toLowerCase().includes("ta")),
};

export const fixtureForecast: ForecastResponse = {
  locationId: 1,
  issuedAt: "2026-12-01T00:00:00Z",
  modelVersion: "cams",
  hourly: [
    { at: "2026-12-01T04:00:00Z", aqi: 84, category: "moderate" },
    { at: "2026-12-01T05:00:00Z", aqi: 95, category: "moderate" },
    { at: "2026-12-01T06:00:00Z", aqi: 112, category: "sensitive" },
  ],
  daily: [
    { date: "2026-12-01", aqiMax: 112, category: "sensitive" },
    { date: "2026-12-02", aqiMax: 60, category: "moderate" },
  ],
};

export const fixtureRecommendation: RecommendationResponse = {
  locationId: 1,
  aqi: 70,
  category: "moderate",
  activity:
    "Aktivitas ringan di luar ruangan masih aman. Kurangi olahraga berat jika sensitif.",
  mask: null,
  tips: [
    {
      title: "Pilih waktu yang tepat",
      body: "Pagi hari (05.00-08.00) biasanya kualitas udaranya paling baik.",
      icon: "sunrise",
    },
  ],
  source: "rules",
};

export const fixtureProfile: Profile = {
  displayName: "Dummy Account 1",
  email: "contoh@atmoguard.com",
  conditions: ["asthma"],
  threshold: "sensitive",
  prefs: { realtime: true, daily: true, forecast: true, weekly: false },
  onboarded: true,
  createdAt: "2026-11-20T08:00:00Z",
};

export const fixtureFavorites: FavoritesResponse = {
  favorites: [
    {
      id: 10,
      location: fixtureLocations[1]!,
      current: {
        aqi: 95,
        category: "moderate",
        observedAt: "2026-12-01T03:00:00Z",
        stale: false,
      },
    },
  ],
};

export const fixtureHaze: HazeResponse = {
  lat: -2.2136,
  lon: 113.9108,
  events: [
    {
      id: 1,
      hotspot: {
        lat: -2.65,
        lon: 114.25,
      },
      hotspotCount: 12,
      detectedAt: "2026-12-01T06:00:00Z",
      distanceKm: 61.4,
      direction: "tenggara",
      windToward: true,
      large: true,
      summary:
        "Angin bertiup dari titik api ke arah kotamu. Asap mungkin sampai, tetapi waktunya belum bisa diperkirakan.",
    },
  ],
};

export const fixturePlan: PlanResponse = {
  locationId: 1,
  date: "2026-12-01",
  windows: [
    {
      activity: "lari_pagi",
      startAt: "2026-11-30T22:00:00Z",
      endAt: "2026-12-01T00:30:00Z",
      status: "safe",
      advice: "Aman untuk lari pagi. Bawa air minum.",
    },
    {
      activity: "antar_sekolah",
      startAt: "2026-11-30T23:30:00Z",
      endAt: "2026-12-01T00:30:00Z",
      status: "caution",
      advice: "Gunakan masker untuk anak dengan riwayat asma.",
    },
  ],
};

export const fixturePersonalThreshold: PersonalThresholdResponse = {
  pm25Threshold: 35.4,
  nSamples: 4,
  isPersonalized: false,
  updatedAt: "2026-12-01T03:00:00Z",
};

export const fixtureSchoolStatus: SchoolStatusResponse = {
  schoolId: 1,
  schoolName: "SDN 1 Palangkaraya",
  forDate: "2026-12-01",
  slot: "pagi",
  status: "batasi",
  reason:
    "PM2.5 diperkirakan meningkat menjelang siang. Batasi olahraga berat di lapangan.",
  aqi: 92,
};
