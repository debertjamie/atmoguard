import type {
  CurrentAqiResponse,
  FavoritesResponse,
  ForecastResponse,
  Location,
  LocationSearchResponse,
  Profile,
  RecommendationResponse,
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
    "Aktivitas ringan di luar ruangan masih aman; kurangi olahraga berat jika sensitif.",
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
