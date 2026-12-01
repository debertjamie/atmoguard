import { z } from "zod";

export const AqiCategorySchema = z.enum([
  "good",
  "moderate",
  "sensitive",
  "unhealthy",
  "hazardous",
]);

export const IspuCategorySchema = z.enum([
  "baik",
  "sedang",
  "tidak_sehat",
  "sangat_tidak_sehat",
  "berbahaya",
]);

export const DominantPollutantSchema = z.enum([
  "pm25",
  "pm10",
  "o3",
  "no2",
  "so2",
  "co",
]);

export const SensitivityConditionSchema = z.enum([
  "umum",
  "asma",
  "lansia",
  "anak",
  "copd",
]);

// --- Common / Error / Health ---

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  timestamp: z.string().datetime(),
  services: z
    .object({
      database: z.enum(["up", "down"]).optional(),
      redis: z.enum(["up", "down"]).optional(),
    })
    .optional(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// --- Locations ---

export const LocationSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  province: z.string(),
  latitude: z.number(),
  longitude: z.number(),
});
export type Location = z.infer<typeof LocationSchema>;

export const LocationSearchQuerySchema = z.object({
  q: z.string().trim().min(1, "Query pencarian tidak boleh kosong"),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});
export type LocationSearchQuery = z.infer<typeof LocationSearchQuerySchema>;

export const LocationSearchResponseSchema = z.object({
  results: z.array(LocationSchema),
});
export type LocationSearchResponse = z.infer<
  typeof LocationSearchResponseSchema
>;

// --- AQI & Pollutants ---

export const PollutantReadingsSchema = z.object({
  pm25: z.number().nullable(),
  pm10: z.number().nullable(),
  o3: z.number().nullable(),
  no2: z.number().nullable(),
  so2: z.number().nullable(),
  co: z.number().nullable(),
});
export type PollutantReadings = z.infer<typeof PollutantReadingsSchema>;

export const AqiReadingSchema = z.object({
  locationId: z.number().int().positive(),
  observedAt: z.string().datetime(),
  aqi: z.number().int().min(0),
  category: AqiCategorySchema,
  ispu: z.number().int().min(0).optional(),
  ispuCategory: IspuCategorySchema.optional(),
  dominantPollutant: DominantPollutantSchema,
  pollutants: PollutantReadingsSchema,
  source: z.string(),
  stale: z.boolean(),
});
export type AqiReading = z.infer<typeof AqiReadingSchema>;

export const CurrentAqiQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});
export type CurrentAqiQuery = z.infer<typeof CurrentAqiQuerySchema>;

export const CurrentAqiResponseSchema = z.object({
  location: LocationSchema,
  distanceKm: z.number().nonnegative(),
  reading: AqiReadingSchema,
});
export type CurrentAqiResponse = z.infer<typeof CurrentAqiResponseSchema>;

export const LocationAqiResponseSchema = z.object({
  location: LocationSchema,
  reading: AqiReadingSchema,
});
export type LocationAqiResponse = z.infer<typeof LocationAqiResponseSchema>;

export const AqiHistoryQuerySchema = z.object({
  hours: z.coerce.number().int().min(1).max(168).default(24),
});
export type AqiHistoryQuery = z.infer<typeof AqiHistoryQuerySchema>;

export const AqiHistoryPointSchema = z.object({
  observedAt: z.string().datetime(),
  aqi: z.number().int().min(0),
  category: AqiCategorySchema,
  ispu: z.number().int().min(0).optional(),
  pm25: z.number().nullable(),
});
export type AqiHistoryPoint = z.infer<typeof AqiHistoryPointSchema>;

export const AqiHistoryResponseSchema = z.object({
  locationId: z.number().int().positive(),
  points: z.array(AqiHistoryPointSchema),
});
export type AqiHistoryResponse = z.infer<typeof AqiHistoryResponseSchema>;

// --- Forecast ---

export const ForecastHourlyPointSchema = z.object({
  targetAt: z.string().datetime(),
  aqi: z.number().int().min(0),
  category: AqiCategorySchema,
  pm25: z.number().nullable(),
});
export type ForecastHourlyPoint = z.infer<typeof ForecastHourlyPointSchema>;

export const ForecastDailyPointSchema = z.object({
  date: z.string(),
  aqiMin: z.number().int().min(0),
  aqiMax: z.number().int().min(0),
  category: AqiCategorySchema,
});
export type ForecastDailyPoint = z.infer<typeof ForecastDailyPointSchema>;

export const ForecastResponseSchema = z.object({
  locationId: z.number().int().positive(),
  issuedAt: z.string().datetime(),
  modelVersion: z.string(),
  hourly: z.array(ForecastHourlyPointSchema),
  daily: z.array(ForecastDailyPointSchema),
});
export type ForecastResponse = z.infer<typeof ForecastResponseSchema>;

// --- Recommendations ---

export const RecommendationQuerySchema = z.object({
  conditions: z.string().optional(),
});
export type RecommendationQuery = z.infer<typeof RecommendationQuerySchema>;

export const RecommendationResponseSchema = z.object({
  aqi: z.number().int().min(0),
  category: AqiCategorySchema,
  activity: z.string(),
  mask: z.string(),
  tips: z.array(z.string()),
  source: z.enum(["rule", "llm"]),
});
export type RecommendationResponse = z.infer<
  typeof RecommendationResponseSchema
>;

// --- Profile & Favorites ---

export const ProfileSchema = z.object({
  displayName: z.string().nullable(),
  conditions: z.array(SensitivityConditionSchema),
  alertThreshold: z.number().int().min(0).max(500),
  notificationsEnabled: z.boolean(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const UpdateProfileSchema = ProfileSchema.partial();
export type UpdateProfile = z.infer<typeof UpdateProfileSchema>;

export const FavoriteSchema = z.object({
  locationId: z.number().int().positive(),
  location: LocationSchema,
});
export type Favorite = z.infer<typeof FavoriteSchema>;

export const CreateFavoriteSchema = z.object({
  locationId: z.number().int().positive(),
});
export type CreateFavorite = z.infer<typeof CreateFavoriteSchema>;

export const FavoritesResponseSchema = z.object({
  favorites: z.array(FavoriteSchema),
});
export type FavoritesResponse = z.infer<typeof FavoritesResponseSchema>;

// --- Route Param Helpers ---

export const LocationIdParamSchema = z.object({
  locationId: z.coerce.number().int().positive(),
});

export const IdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const endpoints = {
  health: "/api/v1/health",
  locationsSearch: "/api/v1/locations/search",
  aqiCurrent: "/api/v1/aqi/current",
  aqiLocation: (id: number | string) => `/api/v1/aqi/locations/${id}`,
  aqiLocationHistory: (id: number | string) =>
    `/api/v1/aqi/locations/${id}/history`,
  forecast: (locationId: number | string) => `/api/v1/forecast/${locationId}`,
  recommendations: (locationId: number | string) =>
    `/api/v1/recommendations/${locationId}`,
  meProfile: "/api/v1/me/profile",
  meFavorites: "/api/v1/me/favorites",
  meFavoriteItem: (locationId: number | string) =>
    `/api/v1/me/favorites/${locationId}`,
} as const;
