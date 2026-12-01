import type {
  AqiHistoryResponse,
  CurrentAqiResponse,
  FavoritesResponse,
  ForecastResponse,
  HazeResponse,
  Location,
  LocationAqiResponse,
  LocationSearchResponse,
  PersonalThresholdResponse,
  PlanResponse,
  Profile,
  RecommendationResponse,
  SchoolStatusResponse,
} from "./schemas";

export const fixtureLocationYogyakarta: Location = {
  id: 1,
  name: "Yogyakarta",
  slug: "yogyakarta",
  province: "DI Yogyakarta",
  latitude: -7.7956,
  longitude: 110.3695,
};

export const fixtureLocationPalangkaraya: Location = {
  id: 2,
  name: "Palangkaraya",
  slug: "palangkaraya",
  province: "Kalimantan Tengah",
  latitude: -2.2136,
  longitude: 113.9108,
};

export const fixtureLocationSearch: LocationSearchResponse = {
  results: [fixtureLocationYogyakarta, fixtureLocationPalangkaraya],
};

export const fixtureCurrentAqi: CurrentAqiResponse = {
  location: fixtureLocationYogyakarta,
  distanceKm: 1.2,
  reading: {
    locationId: 1,
    observedAt: "2026-12-01T03:00:00Z",
    aqi: 70,
    category: "moderate",
    ispu: 62,
    ispuCategory: "sedang",
    dominantPollutant: "pm25",
    pollutants: {
      pm25: 21,
      pm10: 48,
      o3: 32,
      no2: 18,
      so2: null,
      co: 0.6,
    },
    source: "open-meteo",
    stale: false,
  },
};

export const fixtureLocationAqi: LocationAqiResponse = {
  location: fixtureCurrentAqi.location,
  reading: fixtureCurrentAqi.reading,
};

export const fixtureAqiHistory: AqiHistoryResponse = {
  locationId: 1,
  points: [
    {
      observedAt: "2026-12-01T01:00:00Z",
      aqi: 64,
      category: "moderate",
      ispu: 58,
      pm25: 18.5,
    },
    {
      observedAt: "2026-12-01T02:00:00Z",
      aqi: 68,
      category: "moderate",
      ispu: 60,
      pm25: 20.1,
    },
    {
      observedAt: "2026-12-01T03:00:00Z",
      aqi: 70,
      category: "moderate",
      ispu: 62,
      pm25: 21.0,
    },
  ],
};

export const fixtureForecast: ForecastResponse = {
  locationId: 1,
  issuedAt: "2026-12-01T03:00:00Z",
  modelVersion: "cams",
  hourly: [
    {
      targetAt: "2026-12-01T04:00:00Z",
      aqi: 72,
      category: "moderate",
      pm25: 22.0,
    },
    {
      targetAt: "2026-12-01T05:00:00Z",
      aqi: 78,
      category: "moderate",
      pm25: 24.8,
    },
  ],
  daily: [
    {
      date: "2026-12-01",
      aqiMin: 58,
      aqiMax: 84,
      category: "moderate",
    },
  ],
};

export const fixtureRecommendation: RecommendationResponse = {
  aqi: 70,
  category: "moderate",
  activity: "Aktivitas luar ruangan masih aman, kurangi olahraga berat bila sensitif.",
  mask: "Pertimbangkan masker bedah/KN95 untuk kelompok sensitif.",
  tips: [
    "Kelompok dengan asma sebaiknya membawa inhaler saat beraktivitas di luar.",
    "Pantau pembaruan kualitas udara sebelum sore hari.",
  ],
  source: "rule",
};

export const fixtureProfile: Profile = {
  displayName: "Aufa",
  conditions: ["umum"],
  alertThreshold: 100,
  notificationsEnabled: true,
};

export const fixtureFavorites: FavoritesResponse = {
  favorites: [
    {
      locationId: 1,
      location: fixtureLocationYogyakarta,
    },
  ],
};

export const fixtureHaze: HazeResponse = {
  lat: -2.2136,
  lon: 113.9108,
  events: [
    {
      id: 1,
      hotspotLatitude: -2.65,
      hotspotLongitude: 114.25,
      distanceKm: 61.4,
      etaAt: "2026-12-01T12:00:00Z",
      expectedPm25: 68.5,
      confidence: "medium",
      summary: "Asap dari klaster titik api tenggara diperkirakan tiba ±9 jam lagi.",
    },
  ],
};

export const fixturePlan: PlanResponse = {
  locationId: 1,
  date: "2026-12-01",
  windows: [
    {
      activity: "lari_pagi",
      startAt: "2026-12-01T05:00:00Z",
      endAt: "2026-12-01T07:30:00Z",
      status: "safe",
      advice: "Aman untuk lari pagi; bawa air minum.",
    },
    {
      activity: "antar_sekolah",
      startAt: "2026-12-01T06:30:00Z",
      endAt: "2026-12-01T07:30:00Z",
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
  reason: "PM2.5 diperkirakan meningkat menjelang siang; batasi olahraga berat di lapangan.",
  aqi: 92,
};

export const fixtures = {
  fixtureLocationYogyakarta,
  fixtureLocationPalangkaraya,
  fixtureLocationSearch,
  fixtureCurrentAqi,
  fixtureLocationAqi,
  fixtureAqiHistory,
  fixtureForecast,
  fixtureRecommendation,
  fixtureProfile,
  fixtureFavorites,
  fixtureHaze,
  fixturePlan,
  fixturePersonalThreshold,
  fixtureSchoolStatus,
};
