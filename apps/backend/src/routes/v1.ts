import { verifyWebhook } from "@clerk/backend/webhooks";
import { Router } from "express";
import {
  AddFavoriteBodySchema,
  AdminReportsQuerySchema,
  type AdminReportsResponse,
  type AdminSheltersResponse,
  type AdminSourcesResponse,
  AqiHistoryQuerySchema,
  type AqiHistoryResponse,
  type CreateCheckin,
  CreateCheckinSchema,
  type DeleteAccountResponse,
  type CreateReportBody,
  CreateReportBodySchema,
  CurrentAqiQuerySchema,
  type DeletePushSubscriptionBody,
  DeletePushSubscriptionBodySchema,
  type CurrentAqiResponse,
  type FamilyMemberBody,
  FamilyMemberBodySchema,
  type FamilyMembersResponse,
  type FavoritesResponse,
  fixtures,
  type ForecastResponse,
  type HazeResponse,
  type HealthResponse,
  IdParamSchema,
  type LocationAqiResponse,
  LocationIdParamSchema,
  LocationSearchQuerySchema,
  type LocationSearchResponse,
  type NearbyReportsResponse,
  PlanQuerySchema,
  type PlanResponse,
  type PushSubscriptionBody,
  PushSubscriptionBodySchema,
  type PushPublicKeyResponse,
  type PushSubscriptionResponse,
  type RealtimeNegotiateResponse,
  RecommendationQuerySchema,
  type RecommendationResponse,
  type ReviewReportBody,
  ReviewReportBodySchema,
  type SchoolStatusResponse,
  type ShelterBody,
  ShelterBodySchema,
  type SheltersResponse,
  type UpdateFamilyMemberBody,
  UpdateFamilyMemberBodySchema,
  type UpdateProfileBody,
  UpdateProfileBodySchema,
  type WeeklyReportQuery,
  WeeklyReportQuerySchema,
  type WeeklyReportResponse,
  type UserExportResponse,
} from "@atmoguard/shared";
import {
  findLocationByIdRepo,
  findNearestLocationRepo,
  getAqiHistoryRepo,
  getForecastRepo,
  getLatestReadingRepo,
  listLocationsRepo,
  searchLocationsRepo,
} from "../db/aqiRepo";
import { isDatabaseReady, isSupabaseConfigured } from "../config/supabase";
import { ensureUserByClerkId } from "../db/userRepo";
import {
  getIngestionStatus,
  ingestLocations,
} from "../ingestion/openMeteo";
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  requireRole,
  type TokenVerifier,
} from "../middleware/auth";
import { requireCronSecret } from "../middleware/cron";
import { FIRMS_SOURCES, ingestFirms } from "../ingestion/firms";
import { edgeCache } from "../middleware/edgeCache";
import { authRateLimiter } from "../middleware/rateLimit";
import {
  sendError,
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validate";
import { deleteAccount, exportAccount } from "../services/accountService";
import { getPlan, getRecommendation, getSchoolStatus } from "../services/adviceService";
import { getHaze } from "../services/hazeService";
import { cache, cacheKeys } from "../services/cache";
import { weeklyReport } from "../services/reportService";
import {
  deleteSubscription,
  isPushConfigured,
  runAirAlerts,
  saveSubscription,
  vapidPublicKey,
} from "../services/pushService";
import {
  createCheckin,
  getPersonalThreshold,
} from "../services/checkinService";
import {
  addFamilyMember,
  listFamily,
  removeFamilyMember,
  updateFamilyMember,
} from "../services/familyService";
import {
  addFavorite,
  getFavorites,
  getProfile,
  removeFavorite,
  updateProfile,
} from "../services/meService";
import {
  adminListReports,
  adminListShelters,
  createReport,
  createShelter,
  deleteShelter,
  listNearbyReports,
  listNearbyShelters,
  reviewReport,
  updateShelter,
} from "../services/communityService";

export function createV1Router(verifyToken?: TokenVerifier) {
  const router = Router();
  const requireAuth = createAuthMiddleware(verifyToken);

  // Pemeriksaan kesiapan. Smoke test deploy memakai /api/health di app.ts, yang selalu 200.
  router.get("/health", async (_req, res) => {
    const [db, cacheOk] = await Promise.all([isDatabaseReady(), cache.ping()]);
    const body: HealthResponse = {
      status: db && cacheOk ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      checks: { db, cache: cacheOk },
    };
    res.status(db && cacheOk ? 200 : 503).json(body);
  });

  router.get(
    "/locations/search",
    validateQuery(LocationSearchQuerySchema),
    async (_req, res) => {
      const { q, limit } = res.locals.query as { q: string; limit: number };
      const results = await searchLocationsRepo(q, limit);
      const body: LocationSearchResponse = { results };
      return res.json(body);
    },
  );

  router.get(
    "/aqi/current",
    validateQuery(CurrentAqiQuerySchema),
    async (_req, res) => {
      const { lat, lon } = res.locals.query as { lat: number; lon: number };
      const { location, distanceKm } = await findNearestLocationRepo(lat, lon);
      const reading = await getLatestReadingRepo(location.id);
      const body: CurrentAqiResponse = {
        location,
        distanceKm,
        reading,
      };
      return res.json(body);
    },
  );

  router.get(
    "/aqi/locations/:id",
    edgeCache(300, 600),
    validateParams(IdParamSchema),
    async (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const cached = await cache.get<LocationAqiResponse>(cacheKeys.aqiLatest(id));
      if (cached) {
        return res.json(cached);
      }

      const location = await findLocationByIdRepo(id);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }

      const reading = await getLatestReadingRepo(id);
      const body: LocationAqiResponse = {
        location,
        reading,
      };
      await cache.set(cacheKeys.aqiLatest(id), body, 600);
      return res.json(body);
    },
  );

  router.get(
    "/aqi/locations/:id/history",
    validateParams(IdParamSchema),
    validateQuery(AqiHistoryQuerySchema),
    async (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const { hours } = res.locals.query as { hours: number };
      const location = await findLocationByIdRepo(id);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const points = await getAqiHistoryRepo(id, hours);
      const body: AqiHistoryResponse = {
        locationId: id,
        points,
      };
      return res.json(body);
    },
  );

  router.get(
    "/forecast/:locationId",
    edgeCache(300, 600),
    validateParams(LocationIdParamSchema),
    async (_req, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const cached = await cache.get<ForecastResponse>(
        cacheKeys.aqiForecast(locationId),
      );
      if (cached) {
        return res.json(cached);
      }

      const location = await findLocationByIdRepo(locationId);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const forecast = await getForecastRepo(locationId);
      if (!forecast) {
        if (isSupabaseConfigured()) {
          return sendError(res, 503, "UPSTREAM_UNAVAILABLE", "Prakiraan untuk kota ini belum tersedia. Coba lagi beberapa menit lagi.");
        }
        // Data contoh hanya untuk pengembangan tanpa database, tidak di-cache.
        return res.json({ ...fixtures.fixtureForecast, locationId } satisfies ForecastResponse);
      }
      await cache.set(cacheKeys.aqiForecast(locationId), forecast, 3600);
      return res.json(forecast);
    },
  );

  router.get(
    "/recommendations/:locationId",
    validateParams(LocationIdParamSchema),
    validateQuery(RecommendationQuerySchema),
    async (_req, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const location = await findLocationByIdRepo(locationId);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const body: RecommendationResponse = await getRecommendation(locationId);
      return res.json(body);
    },
  );

  // --- Authenticated /me endpoints ---

  router.get("/me/profile", authRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const profile = await getProfile(req.user!.id, req.user?.email);
    return res.json(profile);
  });

  router.patch(
    "/me/profile",
    authRateLimiter,
    requireAuth,
    validateBody(UpdateProfileBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const patch = res.locals.body as UpdateProfileBody;
      const updated = await updateProfile(req.user!.id, patch, req.user?.email);
      return res.json(updated);
    },
  );

  router.get(
    "/me/favorites",
    authRateLimiter,
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const body: FavoritesResponse = {
        favorites: await getFavorites(req.user!.id),
      };
      return res.json(body);
    },
  );

  router.post(
    "/me/favorites",
    authRateLimiter,
    requireAuth,
    validateBody(AddFavoriteBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const { locationId } = res.locals.body as { locationId: number };
      const result = await addFavorite(req.user!.id, locationId);
      if (!result.ok) {
        return sendError(res, result.status, result.code, result.message);
      }
      return res.status(201).json(result.favorite);
    },
  );

  router.delete(
    "/me/favorites/:locationId",
    authRateLimiter,
    requireAuth,
    validateParams(LocationIdParamSchema),
    async (req: AuthenticatedRequest, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const removed = await removeFavorite(req.user!.id, locationId);
      if (!removed) {
        return sendError(
          res,
          404,
          "NOT_FOUND",
          "Lokasi tidak ada di daftar favorit",
        );
      }
      return res.status(204).send();
    },
  );

  // --- UU PDP: unduh dan hapus data pribadi ---

  router.get("/me/export", authRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const body: UserExportResponse = await exportAccount(req.user!.id, req.user?.email);
    return res.json(body);
  });

  router.delete("/me", authRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    await deleteAccount(req.user!.id);
    const body: DeleteAccountResponse = { deleted: true, deletedAt: new Date().toISOString() };
    return res.json(body);
  });

  // --- FR14: mode keluarga ---

  router.get("/me/family", authRateLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
    const body: FamilyMembersResponse = { members: await listFamily(req.user!.id) };
    return res.json(body);
  });

  router.post(
    "/me/family",
    authRateLimiter,
    requireAuth,
    validateBody(FamilyMemberBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const result = await addFamilyMember(req.user!.id, res.locals.body as FamilyMemberBody);
      if (!result.ok) return sendError(res, result.status, result.code, result.message);
      return res.status(201).json(result.member);
    },
  );

  router.patch(
    "/me/family/:id",
    authRateLimiter,
    requireAuth,
    validateParams(IdParamSchema),
    validateBody(UpdateFamilyMemberBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const { id } = res.locals.params as { id: number };
      const result = await updateFamilyMember(req.user!.id, id, res.locals.body as UpdateFamilyMemberBody);
      if (!result.ok) return sendError(res, result.status, result.code, result.message);
      return res.json(result.member);
    },
  );

  router.delete(
    "/me/family/:id",
    authRateLimiter,
    requireAuth,
    validateParams(IdParamSchema),
    async (req: AuthenticatedRequest, res) => {
      const { id } = res.locals.params as { id: number };
      if (!(await removeFamilyMember(req.user!.id, id))) {
        return sendError(res, 404, "NOT_FOUND", "Anggota keluarga tidak ditemukan");
      }
      return res.status(204).send();
    },
  );

  // --- Sprint 3: Haze (FR7), Plan (FR9), Check-in & Threshold (FR8), School (FR10) ---

  router.get(
    "/haze",
    edgeCache(300, 600),
    validateQuery(CurrentAqiQuerySchema),
    async (_req, res) => {
      const { lat, lon } = res.locals.query as { lat: number; lon: number };
      const body: HazeResponse = await getHaze(lat, lon);
      return res.json(body);
    },
  );

  router.get(
    "/plan/:locationId",
    validateParams(LocationIdParamSchema),
    validateQuery(PlanQuerySchema),
    async (_req, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const location = await findLocationByIdRepo(locationId);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const body: PlanResponse = await getPlan(locationId);
      return res.json(body);
    },
  );

  router.post(
    "/me/checkins",
    authRateLimiter,
    requireAuth,
    validateBody(CreateCheckinSchema),
    async (req: AuthenticatedRequest, res) => {
      const input = res.locals.body as CreateCheckin;
      const { record, created } = await createCheckin(req.user!.id, input);
      return res.status(created ? 201 : 200).json(record);
    },
  );

  router.get(
    "/me/threshold",
    authRateLimiter,
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const body = await getPersonalThreshold(req.user!.id);
      return res.json(body);
    },
  );

  router.get(
    "/schools/:id/status",
    edgeCache(300, 600),
    validateParams(IdParamSchema),
    async (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const body: SchoolStatusResponse | null = await getSchoolStatus(id);
      if (!body) {
        return sendError(res, 404, "NOT_FOUND", "Sekolah tidak ditemukan");
      }
      return res.json(body);
    },
  );

  // --- Real-time (FR11) & Notifications (FR5, FR10) ---

  router.get("/realtime/negotiate", (_req, res) => {
    const configured = Boolean(process.env.WEBPUBSUB_CONNECTION_STRING);
    const body: RealtimeNegotiateResponse = {
      mode: configured ? "webpubsub" : "polling-fallback",
      pollIntervalSeconds: 300,
    };
    return res.json(body);
  });

  router.post(
    "/schools/:id/broadcast",
    authRateLimiter,
    requireAuth,
    requireRole("school_admin", "admin"),
    validateParams(IdParamSchema),
    (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const acsConfigured = Boolean(process.env.ACS_CONNECTION_STRING);
      return res.status(202).json({
        schoolId: id,
        queued: true,
        provider: acsConfigured ? "azure-communication-services" : "dry-run",
      });
    },
  );

  router.post("/webhooks/whatsapp", authRateLimiter, (req, res) => {
    const expectedSecret = process.env.ACS_WEBHOOK_SECRET;
    const providedSecret = req.headers["x-acs-webhook-secret"];
    if (!expectedSecret || providedSecret !== expectedSecret) {
      return sendError(
        res,
        401,
        "UNAUTHORIZED",
        "Invalid or missing ACS webhook signature",
      );
    }

    return res.status(200).json({
      received: true,
      eventCount: Array.isArray(req.body) ? req.body.length : 1,
    });
  });

  // --- Push Subscriptions (FR5), Weekly Report (FR12), & Clerk Webhook ---

  router.post(
    "/me/push-subscriptions",
    authRateLimiter,
    requireAuth,
    validateBody(PushSubscriptionBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const sub = res.locals.body as PushSubscriptionBody;
      if (!(await findLocationByIdRepo(sub.locationId))) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      if (!(await saveSubscription(req.user!.id, sub))) {
        return sendError(res, 500, "INTERNAL", "Gagal menyimpan langganan notifikasi");
      }
      const body: PushSubscriptionResponse = {
        saved: true,
        endpoint: sub.endpoint,
      };
      return res.status(201).json(body);
    },
  );

  router.delete(
    "/me/push-subscriptions",
    authRateLimiter,
    requireAuth,
    validateBody(DeletePushSubscriptionBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const { endpoint } = res.locals.body as DeletePushSubscriptionBody;
      if (!(await deleteSubscription(req.user!.id, endpoint))) {
        return sendError(res, 500, "INTERNAL", "Gagal menghapus langganan notifikasi");
      }
      return res.status(204).end();
    },
  );

  router.get("/push/public-key", (_req, res) => {
    const body: PushPublicKeyResponse = { publicKey: isPushConfigured() ? vapidPublicKey() : null };
    res.json(body);
  });

  router.post("/internal/air-alerts", authRateLimiter, requireCronSecret, async (_req, res) => {
    if (!isPushConfigured()) {
      return sendError(res, 503, "UPSTREAM_UNAVAILABLE", "Web Push belum dikonfigurasi");
    }
    try {
      return res.json(await runAirAlerts());
    } catch (err) {
      console.error("Pengecekan peringatan gagal", err);
      return sendError(res, 500, "INTERNAL", "Pengecekan peringatan gagal");
    }
  },
  );

  router.get(
    "/me/report",
    authRateLimiter,
    requireAuth,
    validateQuery(WeeklyReportQuerySchema),
    async (req: AuthenticatedRequest, res) => {
      const { locationId } = res.locals.query as WeeklyReportQuery;
      if (!(await findLocationByIdRepo(locationId))) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const body: WeeklyReportResponse = await weeklyReport(req.user!.id, locationId);
      return res.json(body);
    },
  );

  router.post("/webhooks/clerk", authRateLimiter, async (req, res) => {
    const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!signingSecret) {
      return sendError(
        res,
        401,
        "UNAUTHORIZED",
        "Clerk webhook signing secret is not configured",
      );
    }

    try {
      const rawBody =
        (req as typeof req & { rawBody?: Buffer }).rawBody ??
        Buffer.from(JSON.stringify(req.body ?? {}));
      const headers = new Headers();
      for (const [key, val] of Object.entries(req.headers)) {
        if (typeof val === "string") headers.set(key, val);
      }
      const webRequest = new Request(
        `https://${req.headers.host || "localhost"}${req.originalUrl}`,
        {
          method: "POST",
          headers,
          body: new Uint8Array(rawBody),
        },
      );

      const event = await verifyWebhook(webRequest, { signingSecret });
      if (event.type === "user.created" && event.data?.id) {
        const email = event.data.email_addresses?.[0]?.email_address;
        await ensureUserByClerkId(
          event.data.id,
          email,
          event.data.first_name ?? undefined,
        );
      }
      return res.status(200).json({ received: true });
    } catch {
      return sendError(
        res,
        401,
        "UNAUTHORIZED",
        "Invalid Clerk webhook signature",
      );
    }
  });

  // --- Laporan asap warga (FR13) dan tempat udara bersih (FR15) ---

  router.get(
    "/shelters",
    edgeCache(300, 600),
    validateQuery(CurrentAqiQuerySchema),
    async (_req, res) => {
      const { lat, lon } = res.locals.query as { lat: number; lon: number };
      const body: SheltersResponse = { shelters: await listNearbyShelters(lat, lon) };
      return res.json(body);
    },
  );

  router.post(
    "/reports",
    authRateLimiter,
    requireAuth,
    validateBody(CreateReportBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const body = res.locals.body as CreateReportBody;
      return res.status(201).json(await createReport(req.user!.id, body));
    },
  );

  router.get(
    "/reports",
    edgeCache(120, 300),
    validateQuery(CurrentAqiQuerySchema),
    async (_req, res) => {
      const { lat, lon } = res.locals.query as { lat: number; lon: number };
      const body: NearbyReportsResponse = { reports: await listNearbyReports(lat, lon) };
      return res.json(body);
    },
  );

  router.get(
    "/admin/reports",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    validateQuery(AdminReportsQuerySchema),
    async (_req, res) => {
      const { status } = res.locals.query as { status: AdminReportsResponse["reports"][number]["status"] };
      const body: AdminReportsResponse = { reports: await adminListReports(status) };
      return res.json(body);
    },
  );

  router.patch(
    "/admin/reports/:id",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    validateParams(IdParamSchema),
    validateBody(ReviewReportBodySchema),
    async (req: AuthenticatedRequest, res) => {
      const { id } = res.locals.params as { id: number };
      const { status } = res.locals.body as ReviewReportBody;
      const report = await reviewReport(id, status, req.user!.id);
      if (!report) return sendError(res, 404, "NOT_FOUND", "Laporan tidak ditemukan");
      return res.json(report);
    },
  );

  router.get(
    "/admin/shelters",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    async (_req, res) => {
      const body: AdminSheltersResponse = { shelters: await adminListShelters() };
      return res.json(body);
    },
  );

  router.post(
    "/admin/shelters",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    validateBody(ShelterBodySchema),
    async (_req, res) => {
      return res.status(201).json(await createShelter(res.locals.body as ShelterBody));
    },
  );

  router.patch(
    "/admin/shelters/:id",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    validateParams(IdParamSchema),
    validateBody(ShelterBodySchema.partial()),
    async (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const shelter = await updateShelter(id, res.locals.body as Partial<ShelterBody>);
      if (!shelter) return sendError(res, 404, "NOT_FOUND", "Tempat tidak ditemukan");
      return res.json(shelter);
    },
  );

  router.delete(
    "/admin/shelters/:id",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    validateParams(IdParamSchema),
    async (_req, res) => {
      const { id } = res.locals.params as { id: number };
      if (!(await deleteShelter(id))) return sendError(res, 404, "NOT_FOUND", "Tempat tidak ditemukan");
      return res.status(204).send();
    },
  );

  // --- Admin Endpoints ---

  router.get(
    "/admin/sources",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    (_req, res) => {
      const body: AdminSourcesResponse = getIngestionStatus();
      return res.json(body);
    },
  );

  router.post(
    "/admin/ingest",
    authRateLimiter,
    requireAuth,
    requireRole("admin"),
    async (_req, res) => {
      try {
        return res.json(await ingestLocations(await listLocationsRepo()));
      } catch (err) {
        console.error("Ingestion gagal", err);
        return sendError(res, 500, "INTERNAL", "Gagal mengambil data udara");
      }
    },
  );

  // Dipanggil setiap jam oleh .github/workflows/air-alerts.yml, sebelum /internal/air-alerts.
  router.post("/internal/ingest", authRateLimiter, requireCronSecret, async (_req, res) => {
    try {
      return res.json(await ingestLocations(await listLocationsRepo()));
    } catch (err) {
      console.error("Ingestion gagal", err);
      return sendError(res, 500, "INTERNAL", "Gagal mengambil data udara");
    }
  });

  // Titik api NASA FIRMS ke tabel fire_hotspots, dipanggil setiap jam oleh .github/workflows/air-alerts.yml.
  router.post("/internal/firms", authRateLimiter, requireCronSecret, async (_req, res) => {
    const mapKey = process.env.FIRMS_MAP_KEY;
    if (!mapKey) {
      return sendError(res, 503, "UPSTREAM_UNAVAILABLE", "FIRMS_MAP_KEY belum dikonfigurasi");
    }
    const summary = await ingestFirms(mapKey);
    // Semua satelit gagal berarti workflow perlu tahu (curl -f), sebagian gagal cukup tercatat.
    return res.status(summary.errors.length === FIRMS_SOURCES.length ? 502 : 200).json(summary);
  });

  return router;
}

export const v1Router = createV1Router();
