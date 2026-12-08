/**
 * Skema API v1 AtmoGuard
 *
 * Konvensi:
 * - JSON memakai camelCase berbahasa Inggris, backend memetakan dari kolom DB (snake_case, sebagian Indonesia)
 * - Waktu: string ISO 8601 UTC (`2026-12-01T03:00:00Z`). Frontend yang mengubah ke WIB/WITA/WIT
 * - SEMUA konsentrasi polutan dalam µg/m³ (termasuk CO), sama dengan Open-Meteo & ISPU
 * - `null` = tidak tersedia dari sumber
 */

import { z } from "zod";
import { AQI_CATEGORIES, ISPU_CATEGORIES } from "./aqi";

export const IsoDateTime = z.iso.datetime({ offset: true });
export const Latitude = z.coerce.number().min(-90).max(90);
export const Longitude = z.coerce.number().min(-180).max(180);

export const AqiCategorySchema = z.enum(AQI_CATEGORIES);
export const IspuCategorySchema = z.enum(ISPU_CATEGORIES);

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.enum([
      "BAD_REQUEST",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "RATE_LIMITED",
      "UPSTREAM_UNAVAILABLE",
      "INTERNAL",
    ]),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const LocationSchema = z.object({
  id: z.number().int().positive(), // locations.location_id
  slug: z.string().regex(/^[a-z0-9-]+$/), // URL /city/[slug]
  name: z.string(), // locations.nama_kota
  province: z.string(), // locations.provinsi
  lat: z.number(),
  lon: z.number(),
});
export type Location = z.infer<typeof LocationSchema>;

export const LocationSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(64),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});
export type LocationSearchQuery = z.infer<typeof LocationSearchQuerySchema>;

export const LocationSearchResponseSchema = z.object({
  results: z.array(LocationSchema),
});
export type LocationSearchResponse = z.infer<
  typeof LocationSearchResponseSchema
>;

/** Konsentrasi dalam µg/m³ */
export const PollutantsSchema = z.object({
  pm25: z.number().nonnegative().nullable(),
  pm10: z.number().nonnegative().nullable(),
  o3: z.number().nonnegative().nullable(),
  no2: z.number().nonnegative().nullable(),
  so2: z.number().nonnegative().nullable(),
  co: z.number().nonnegative().nullable(),
});
export type Pollutants = z.infer<typeof PollutantsSchema>;

export const PollutantKeySchema = PollutantsSchema.keyof();
export type PollutantKey = z.infer<typeof PollutantKeySchema>;

export const DataSourceSchema = z.enum([
  "open-meteo",
  "openweather",
  "waqi",
  "iqair",
  "bmkg",
  "model",
]);

export const AqiReadingSchema = z.object({
  locationId: z.number().int().positive(),
  observedAt: IsoDateTime,
  aqi: z.number().int().nonnegative(), // US AQI
  category: AqiCategorySchema,
  ispu: z.number().int().nonnegative().nullable(),
  ispuCategory: IspuCategorySchema.nullable(),
  dominantPollutant: PollutantKeySchema.nullable(),
  pollutants: PollutantsSchema,
  source: DataSourceSchema,
  /** true jika data lebih tua dari 3 jam, UI akan menampilkan label "diperbarui X jam lalu" */
  stale: z.boolean(),
});
export type AqiReading = z.infer<typeof AqiReadingSchema>;

/** GET /api/v1/aqi/current?lat=...&lon=... */
export const CurrentAqiQuerySchema = z.object({
  lat: Latitude,
  lon: Longitude,
});
export type CurrentAqiQuery = z.infer<typeof CurrentAqiQuerySchema>;

export const CurrentAqiResponseSchema = z.object({
  location: LocationSchema,
  /** Jarak dari koordinat pengguna ke lokasi terdekat yang punya data */
  distanceKm: z.number().nonnegative(),
  reading: AqiReadingSchema,
});
export type CurrentAqiResponse = z.infer<typeof CurrentAqiResponseSchema>;

/** GET /api/v1/aqi/locations/:id */
export const LocationAqiResponseSchema = z.object({
  location: LocationSchema,
  reading: AqiReadingSchema,
});
export type LocationAqiResponse = z.infer<typeof LocationAqiResponseSchema>;

/** GET /api/v1/aqi/locations/:id/history?hours=24, untuk grafik per jam di Home */
export const AqiHistoryQuerySchema = z.object({
  hours: z.coerce.number().int().min(1).max(168).default(24),
});
export const AqiHistoryPointSchema = z.object({
  at: IsoDateTime,
  aqi: z.number().int().nonnegative(),
  pm25: z.number().nonnegative().nullable(),
});
export const AqiHistoryResponseSchema = z.object({
  locationId: z.number().int().positive(),
  points: z.array(AqiHistoryPointSchema),
});
export type AqiHistoryResponse = z.infer<typeof AqiHistoryResponseSchema>;

export const ForecastPointSchema = z.object({
  at: IsoDateTime,
  aqi: z.number().int().nonnegative(),
  category: AqiCategorySchema,
});
export const ForecastDaySchema = z.object({
  date: z.iso.date(), // YYYY-MM-DD, zona waktu lokasi
  aqiMax: z.number().int().nonnegative(),
  category: AqiCategorySchema,
});

/** GET /api/v1/forecast/:locationId */
export const ForecastResponseSchema = z.object({
  locationId: z.number().int().positive(),
  issuedAt: IsoDateTime,
  /** "cams" selama model sendiri belum siap, misal "mlr-2026.12.1" */
  modelVersion: z.string(),
  hourly: z.array(ForecastPointSchema).max(72),
  daily: z.array(ForecastDaySchema).max(7),
});
export type ForecastResponse = z.infer<typeof ForecastResponseSchema>;

/** Sama dengan HEALTH_CONDITIONS di apps/frontend/src/lib/data.ts */
export const HealthConditionSchema = z.enum([
  "none",
  "asthma",
  "heart",
  "elderly",
  "children",
  "respiratory",
]);
export type HealthCondition = z.infer<typeof HealthConditionSchema>;

/** "none" tidak boleh digabung dengan kondisi lain (sama dengan toggleCondition di OnboardingScreen) */
export const HealthConditionsSchema = z
  .array(HealthConditionSchema)
  .min(1)
  .refine((c) => !c.includes("none") || c.length === 1, {
    message: '"none" tidak bisa digabung dengan kondisi lain',
  })
  .refine((c) => new Set(c).size === c.length, { message: "Kondisi duplikat" });

export const HealthTipSchema = z.object({
  title: z.string(),
  body: z.string(),
  icon: z.enum(["mask", "droplet", "leaf", "sunrise", "wind"]),
});

/** GET /api/v1/recommendations/:locationId?conditions=asthma,elderly (login opsional) */
export const RecommendationQuerySchema = z.object({
  /** Diabaikan jika pengguna login, server memakai kondisi dari profil */
  conditions: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(",") : []))
    .pipe(z.array(HealthConditionSchema)),
});

export const RecommendationResponseSchema = z.object({
  locationId: z.number().int().positive(),
  aqi: z.number().int().nonnegative(),
  category: AqiCategorySchema,
  activity: z.string(), // health_recommendations.saran_aktivitas
  mask: z.string().nullable(), // health_recommendations.saran_masker
  tips: z.array(HealthTipSchema).max(5),
  /** "rules" = tabel health_recommendations, "ai" = LLM */
  source: z.enum(["rules", "ai"]),
});
export type RecommendationResponse = z.infer<
  typeof RecommendationResponseSchema
>;

/** Sama dengan THRESHOLD_OPTIONS[].id di frontend */
export const AlertThresholdSchema = z.enum([
  "moderate",
  "sensitive",
  "unhealthy",
]);

/**
 * Preferensi notifikasi. Nama mengikuti OnboardingResult.prefs (realtime, daily, forecast),
 * `weekly` dari ProfilePage. ProfilePage saat ini menamai ulang realtime -> push dan daily -> morning,
 * sebaiknya diseragamkan ke nama di sini.
 */
export const NotificationPrefsSchema = z.object({
  realtime: z.boolean(),
  daily: z.boolean(),
  forecast: z.boolean(),
  weekly: z.boolean(),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefsSchema>;

/** Nama field mengikuti OnboardingResult di frontend (conditions, threshold, prefs) */
export const ProfileSchema = z.object({
  displayName: z.string().min(1).max(80), // users.nama (dari Clerk)
  email: z.email(), // users.email (dari Clerk, read-only)
  conditions: HealthConditionsSchema,
  threshold: AlertThresholdSchema,
  prefs: NotificationPrefsSchema,
  /** false sampai onboarding selesai, frontend memakai ini untuk memutuskan tampil Onboarding atau AppShell */
  onboarded: z.boolean(),
  createdAt: IsoDateTime,
});
export type Profile = z.infer<typeof ProfileSchema>;

/**
 * PATCH /api/v1/me/profile. Dipakai saat onboarding selesai dan di halaman Profil.
 * Email & nama akun diubah lewat Clerk, bukan di sini. `prefs` boleh diisi sebagian
 */
export const UpdateProfileBodySchema = z
  .object({
    conditions: HealthConditionsSchema,
    threshold: AlertThresholdSchema,
    prefs: NotificationPrefsSchema.partial(),
    onboarded: z.literal(true),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "Minimal satu field diubah",
  });
export type UpdateProfileBody = z.infer<typeof UpdateProfileBodySchema>;

export const FavoriteSchema = z.object({
  id: z.number().int().positive(), // favorite_locations.fav_id
  location: LocationSchema,
  /** Ringkasan AQI terkini, null jika lokasi belum punya data */
  current: AqiReadingSchema.pick({
    aqi: true,
    category: true,
    observedAt: true,
    stale: true,
  }).nullable(),
});
export type Favorite = z.infer<typeof FavoriteSchema>;

/** GET /api/v1/me/favorites */
export const FavoritesResponseSchema = z.object({
  favorites: z.array(FavoriteSchema).max(10),
});
export type FavoritesResponse = z.infer<typeof FavoritesResponseSchema>;

/** POST /api/v1/me/favorites, 409 CONFLICT jika sudah ada, 400 jika sudah 10 favorit */
export const AddFavoriteBodySchema = z.object({
  locationId: z.number().int().positive(),
});
export type AddFavoriteBody = z.infer<typeof AddFavoriteBodySchema>;

// --- FR14: mode keluarga, memantau kota anggota keluarga yang tinggal jauh ---

/** Batas anggota per akun. */
export const MAX_FAMILY_MEMBERS = 5;

/** POST /api/v1/me/family. Kondisi dan batas peringatan milik anggota itu, bukan milik pengasuh. */
export const FamilyMemberBodySchema = z.object({
  /** Nama panggilan, dipakai di notifikasi dan pesan pengingat, mis. "Ibu" atau "Kakek Budi". */
  name: z.string().trim().min(1).max(40),
  locationId: z.number().int().positive(),
  conditions: HealthConditionsSchema,
  threshold: AlertThresholdSchema,
});
export type FamilyMemberBody = z.infer<typeof FamilyMemberBodySchema>;

/** PATCH /api/v1/me/family/:id, boleh sebagian. */
export const UpdateFamilyMemberBodySchema = FamilyMemberBodySchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  { message: "Minimal satu field diubah" },
);
export type UpdateFamilyMemberBody = z.infer<typeof UpdateFamilyMemberBodySchema>;

export const FamilyMemberSchema = FamilyMemberBodySchema.omit({ locationId: true }).extend({
  id: z.number().int().positive(), // family_links.link_id
  location: LocationSchema,
  /** Ringkasan AQI terkini kota anggota, null jika kotanya belum punya data */
  current: FavoriteSchema.shape.current,
});
export type FamilyMember = z.infer<typeof FamilyMemberSchema>;

/** GET /api/v1/me/family */
export const FamilyMembersResponseSchema = z.object({
  members: z.array(FamilyMemberSchema).max(MAX_FAMILY_MEMBERS),
});
export type FamilyMembersResponse = z.infer<typeof FamilyMembersResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  timestamp: IsoDateTime,
  checks: z.object({ db: z.boolean(), cache: z.boolean() }).optional(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// --- Route Param Helpers ---

export const LocationIdParamSchema = z.object({
  locationId: z.coerce.number().int().positive(),
});

export const IdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

// --- Sprint 3: Haze ETA (FR7), Plan (FR9), Check-in & Threshold (FR8), School (FR10) ---

/**
 * Satu kelompok titik api NASA FIRMS 24 jam terakhir di sekitar kota. Tanpa jam tiba: uji pada 109 kejadian nyata
 * menunjukkan perkiraan jam tiba belum lebih akurat daripada tebakan tetap (lihat apps/ml/eval_haze_eta.py).
 */
export const HazeEventSchema = z.object({
  id: z.number().int().positive(),
  /** Titik tengah kelompok titik api */
  hotspot: z.object({
    lat: z.number(),
    lon: z.number(),
  }),
  hotspotCount: z.number().int().positive(),
  detectedAt: IsoDateTime,
  distanceKm: z.number().nonnegative(),
  /** Arah titik api dilihat dari kota, mis. "tenggara" */
  direction: z.string(),
  /** Angin saat ini bertiup dari titik api ke arah kota. `null` bila data angin gagal diambil. */
  windToward: z.boolean().nullable(),
  /** Minimal 5 titik dengan total FRP minimal 50 MW. Kelompok lebih kecil jarang membuat asap sampai ke kota. */
  large: z.boolean(),
  summary: z.string(),
});
export type HazeEvent = z.infer<typeof HazeEventSchema>;

export const HazeResponseSchema = z.object({
  lat: z.number(),
  lon: z.number(),
  events: z.array(HazeEventSchema),
});
export type HazeResponse = z.infer<typeof HazeResponseSchema>;

export const ActivityWindowStatusSchema = z.enum([
  "safe",
  "caution",
  "avoid",
]);

export const ActivityWindowSchema = z.object({
  activity: z.string(),
  startAt: IsoDateTime,
  endAt: IsoDateTime,
  status: ActivityWindowStatusSchema,
  advice: z.string(),
});
export type ActivityWindow = z.infer<typeof ActivityWindowSchema>;

export const PlanQuerySchema = z.object({
  activities: z.string().optional(),
});

export const PlanResponseSchema = z.object({
  locationId: z.number().int().positive(),
  date: z.iso.date(),
  windows: z.array(ActivityWindowSchema),
});
export type PlanResponse = z.infer<typeof PlanResponseSchema>;

export const SymptomTypeSchema = z.enum([
  "sesak",
  "batuk",
  "mata_perih",
  "tenggorokan_gatal",
  "tidak_ada",
]);

export const CreateCheckinSchema = z.object({
  locationId: z.number().int().positive(),
  symptoms: z.array(SymptomTypeSchema).min(1),
  inhalerUsed: z.boolean().default(false),
  idempotencyKey: z.string().min(1).max(100).optional(),
});
export type CreateCheckin = z.infer<typeof CreateCheckinSchema>;

export const CheckinRecordSchema = z.object({
  id: z.number().int().positive(),
  locationId: z.number().int().positive(),
  checkedAt: IsoDateTime,
  symptoms: z.array(SymptomTypeSchema),
  inhalerUsed: z.boolean(),
  exposurePm2524h: z.number().nullable(),
});
export type CheckinRecord = z.infer<typeof CheckinRecordSchema>;

export const PersonalThresholdResponseSchema = z.object({
  pm25Threshold: z.number().positive(),
  nSamples: z.number().int().nonnegative(),
  isPersonalized: z.boolean(),
  updatedAt: IsoDateTime,
});
export type PersonalThresholdResponse = z.infer<
  typeof PersonalThresholdResponseSchema
>;

export const SchoolActivityDecisionSchema = z.enum([
  "boleh",
  "batasi",
  "pindah_ke_dalam",
]);

export const SchoolStatusResponseSchema = z.object({
  schoolId: z.number().int().positive(),
  schoolName: z.string(),
  forDate: z.iso.date(),
  slot: z.enum(["pagi", "siang"]),
  status: SchoolActivityDecisionSchema,
  reason: z.string(),
  aqi: z.number().int().nonnegative(),
});
export type SchoolStatusResponse = z.infer<typeof SchoolStatusResponseSchema>;

export const PushSubscriptionBodySchema = z.object({
  endpoint: z.url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  /** Kota yang dipantau dan batas peringatan, dikirim ulang saat berubah. */
  locationId: z.number().int().positive(),
  threshold: AlertThresholdSchema,
});
export type PushSubscriptionBody = z.infer<typeof PushSubscriptionBodySchema>;

export const DeletePushSubscriptionBodySchema = z.object({
  endpoint: z.url(),
});
export type DeletePushSubscriptionBody = z.infer<typeof DeletePushSubscriptionBodySchema>;

/** `null` bila server belum punya kunci VAPID, jadi Web Push belum bisa dipakai. */
export const PushPublicKeyResponseSchema = z.object({
  publicKey: z.string().nullable(),
});
export type PushPublicKeyResponse = z.infer<typeof PushPublicKeyResponseSchema>;

export const PushSubscriptionResponseSchema = z.object({
  saved: z.boolean(),
  endpoint: z.url(),
});
export type PushSubscriptionResponse = z.infer<
  typeof PushSubscriptionResponseSchema
>;

export const WeeklyReportQuerySchema = z.object({
  locationId: z.coerce.number().int().positive(),
});
export type WeeklyReportQuery = z.infer<typeof WeeklyReportQuerySchema>;

/** Tujuh hari WIB terakhir (termasuk hari ini) untuk satu kota, dari data yang tersimpan. */
export const WeeklyReportResponseSchema = z.object({
  locationId: z.number().int().positive(),
  from: z.iso.date(),
  to: z.iso.date(),
  generatedAt: IsoDateTime,
  /** `null` bila belum ada bacaan udara kota itu dalam tujuh hari ini. */
  averageAqi: z.number().int().nonnegative().nullable(),
  worstDay: z
    .object({
      date: z.iso.date(),
      aqi: z.number().int().nonnegative(),
      category: AqiCategorySchema,
    })
    .nullable(),
  /** Catatan gejala dalam tujuh hari ini, dari semua kota. */
  checkinCount: z.number().int().nonnegative(),
  disclaimer: z.string(),
});
export type WeeklyReportResponse = z.infer<typeof WeeklyReportResponseSchema>;

export const RealtimeNegotiateResponseSchema = z.object({
  mode: z.literal("polling-fallback"), // Web PubSub belum dipakai
  pollIntervalSeconds: z.number().int().positive(),
});
export type RealtimeNegotiateResponse = z.infer<
  typeof RealtimeNegotiateResponseSchema
>;

// --- FR15: tempat udara bersih (bentuk sama dengan PR #53) ---

export const CleanAirPlaceSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  type: z.enum(["library", "clinic", "shelter", "mall", "public_building"]),
  lat: z.number(),
  lon: z.number(),
  distanceKm: z.number().nonnegative(),
  hours: z.string().nullable(),
  activeDuringHaze: z.boolean(),
});
export type CleanAirPlace = z.infer<typeof CleanAirPlaceSchema>;

export const SheltersResponseSchema = z.object({
  shelters: z.array(CleanAirPlaceSchema),
});
export type SheltersResponse = z.infer<typeof SheltersResponseSchema>;

// Dikelola admin. Bentuk yang sama tanpa jarak.
export const ShelterSchema = CleanAirPlaceSchema.omit({ distanceKm: true });
export type Shelter = z.infer<typeof ShelterSchema>;

export const ShelterBodySchema = ShelterSchema.omit({ id: true }).extend({
  name: z.string().trim().min(1).max(120),
  hours: z.string().trim().max(60).nullable(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type ShelterBody = z.infer<typeof ShelterBodySchema>;

export const AdminSheltersResponseSchema = z.object({
  shelters: z.array(ShelterSchema),
});
export type AdminSheltersResponse = z.infer<typeof AdminSheltersResponseSchema>;

// --- FR13: laporan asap dari warga (tanpa foto dulu), diperiksa admin sebelum tampil ---

export const HazeLevelSchema = z.enum(["light", "moderate", "thick"]);
export const VisibilitySchema = z.enum(["normal", "reduced", "very_low"]);
export const ReportStatusSchema = z.enum(["pending", "verified", "rejected"]);

export const CreateReportBodySchema = z.object({
  lat: Latitude,
  lon: Longitude,
  haze: HazeLevelSchema,
  visibility: VisibilitySchema,
  burningSmell: z.boolean(),
  note: z.string().trim().max(280).nullable(),
  /** Mencegah laporan ganda saat pengguna menekan kirim lagi. */
  idempotencyKey: z.string().min(1).max(64),
});
export type CreateReportBody = z.infer<typeof CreateReportBodySchema>;

/** Laporan lengkap: hanya untuk pelapor dan admin, karena titiknya bisa berupa rumah pelapor. */
export const CitizenReportSchema = CreateReportBodySchema.omit({
  idempotencyKey: true,
}).extend({
  id: z.number().int().positive(),
  reportedAt: IsoDateTime,
  status: ReportStatusSchema,
});
export type CitizenReport = z.infer<typeof CitizenReportSchema>;

/** Laporan terverifikasi untuk publik: tanpa titik persis dan tanpa catatan. */
export const NearbyReportSchema = CitizenReportSchema.pick({
  id: true,
  reportedAt: true,
  haze: true,
  visibility: true,
  burningSmell: true,
}).extend({ distanceKm: z.number().nonnegative() });
export type NearbyReport = z.infer<typeof NearbyReportSchema>;

export const NearbyReportsResponseSchema = z.object({
  reports: z.array(NearbyReportSchema),
});
export type NearbyReportsResponse = z.infer<typeof NearbyReportsResponseSchema>;

export const AdminReportsQuerySchema = z.object({
  status: ReportStatusSchema.default("pending"),
});

export const AdminReportsResponseSchema = z.object({
  reports: z.array(CitizenReportSchema),
});
export type AdminReportsResponse = z.infer<typeof AdminReportsResponseSchema>;

export const ReviewReportBodySchema = z.object({
  status: z.enum(["verified", "rejected"]),
});
export type ReviewReportBody = z.infer<typeof ReviewReportBodySchema>;

// --- Pengambilan data udara (ingestion) untuk panel admin ---

export const IngestionRunSchema = z.object({
  ranAt: IsoDateTime,
  succeeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  errors: z.array(z.string()),
});
export type IngestionRun = z.infer<typeof IngestionRunSchema>;

export const AdminSourcesResponseSchema = z.object({
  source: z.literal("open-meteo"),
  /** Jumlah kota yang bacaannya tersimpan di memori replika API yang menjawab. */
  cachedLocations: z.number().int().nonnegative(),
  lastRun: IngestionRunSchema.nullable(),
});
export type AdminSourcesResponse = z.infer<typeof AdminSourcesResponseSchema>;

// --- Ekspor dan hapus data pribadi (UU PDP) ---

/** Semua data pribadi milik akun, untuk diunduh pengguna. */
export const UserExportResponseSchema = z.object({
  exportedAt: IsoDateTime,
  profile: ProfileSchema,
  favorites: z.array(FavoriteSchema),
  family: z.array(FamilyMemberSchema),
  checkins: z.array(CheckinRecordSchema),
  reports: z.array(CitizenReportSchema),
});
export type UserExportResponse = z.infer<typeof UserExportResponseSchema>;

export const DeleteAccountResponseSchema = z.object({
  deleted: z.literal(true),
  deletedAt: IsoDateTime,
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponseSchema>;
