import { Router } from "express";
import { z } from "zod";
import {
  AddFavoriteBodySchema,
  AqiHistoryQuerySchema,
  type AqiHistoryResponse,
  type CreateCheckin,
  CreateCheckinSchema,
  CurrentAqiQuerySchema,
  type CurrentAqiResponse,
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
  PlanQuerySchema,
  type PlanResponse,
  RecommendationQuerySchema,
  type RecommendationResponse,
  type SchoolStatusResponse,
  type UpdateProfileBody,
  UpdateProfileBodySchema,
} from "@atmoguard/shared";
import {
  findLocationByIdRepo,
  findNearestLocationRepo,
  getAqiHistoryRepo,
  getLatestReadingRepo,
  searchLocationsRepo,
} from "../db/aqiRepo";
import { ensureUserByClerkId } from "../db/userRepo";
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  type TokenVerifier,
} from "../middleware/auth";
import { edgeCache } from "../middleware/edgeCache";
import { authRateLimiter } from "../middleware/rateLimit";
import {
  sendError,
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validate";
import { cache, cacheKeys } from "../services/cache";
import {
  createCheckin,
  getPersonalThreshold,
} from "../services/checkinService";
import {
  addFavorite,
  getFavorites,
  getProfile,
  removeFavorite,
  updateProfile,
} from "../services/meService";

const PushSubscriptionBodySchema = z.object({
  endpoint: z.url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const pushSubscriptionsByUser = new Map<
  string,
  Array<z.infer<typeof PushSubscriptionBodySchema>>
>();

export function createV1Router(verifyToken?: TokenVerifier) {
  const router = Router();
  const requireAuth = createAuthMiddleware(verifyToken);

  router.get("/health", (_req, res) => {
    const body: HealthResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
    };
    res.json(body);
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
      const cached = cache.get<LocationAqiResponse>(cacheKeys.aqiLatest(id));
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
      cache.set(cacheKeys.aqiLatest(id), body, 600);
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
      const cached = cache.get<ForecastResponse>(
        cacheKeys.aqiForecast(locationId),
      );
      if (cached) {
        return res.json(cached);
      }

      const location = await findLocationByIdRepo(locationId);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const body: ForecastResponse = {
        ...fixtures.fixtureForecast,
        locationId,
      };
      cache.set(cacheKeys.aqiForecast(locationId), body, 3600);
      return res.json(body);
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
      const body: RecommendationResponse = {
        ...fixtures.fixtureRecommendation,
        locationId,
      };
      return res.json(body);
    },
  );

  // --- Authenticated /me endpoints ---

  router.get("/me/profile", authRateLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
    const profile = getProfile(req.user!.id, req.user?.email);
    return res.json(profile);
  });

  router.patch(
    "/me/profile",
    authRateLimiter,
    requireAuth,
    validateBody(UpdateProfileBodySchema),
    (req: AuthenticatedRequest, res) => {
      const patch = res.locals.body as UpdateProfileBody;
      const updated = updateProfile(req.user!.id, patch, req.user?.email);
      return res.json(updated);
    },
  );

  router.get(
    "/me/favorites",
    authRateLimiter,
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const body: FavoritesResponse = {
        favorites: getFavorites(req.user!.id),
      };
      return res.json(body);
    },
  );

  router.post(
    "/me/favorites",
    authRateLimiter,
    requireAuth,
    validateBody(AddFavoriteBodySchema),
    (req: AuthenticatedRequest, res) => {
      const { locationId } = res.locals.body as { locationId: number };
      const result = addFavorite(req.user!.id, locationId);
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
    (req: AuthenticatedRequest, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const removed = removeFavorite(req.user!.id, locationId);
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

  // --- Sprint 3: Haze (FR7), Plan (FR9), Check-in & Threshold (FR8), School (FR10) ---

  router.get(
    "/haze",
    edgeCache(300, 600),
    validateQuery(CurrentAqiQuerySchema),
    (_req, res) => {
      const { lat, lon } = res.locals.query as { lat: number; lon: number };
      const body: HazeResponse = {
        ...fixtures.fixtureHaze,
        lat,
        lon,
      };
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
      const body: PlanResponse = {
        ...fixtures.fixturePlan,
        locationId,
      };
      return res.json(body);
    },
  );

  router.post(
    "/me/checkins",
    authRateLimiter,
    requireAuth,
    validateBody(CreateCheckinSchema),
    (req: AuthenticatedRequest, res) => {
      const input = res.locals.body as CreateCheckin;
      const { record, created } = createCheckin(req.user!.id, input);
      return res.status(created ? 201 : 200).json(record);
    },
  );

  router.get(
    "/me/threshold",
    authRateLimiter,
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const body = getPersonalThreshold(req.user!.id);
      return res.json(body);
    },
  );

  router.get(
    "/schools/:id/status",
    edgeCache(300, 600),
    validateParams(IdParamSchema),
    (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const body: SchoolStatusResponse = {
        ...fixtures.fixtureSchoolStatus,
        schoolId: id,
      };
      return res.json(body);
    },
  );

  // --- Real-time (FR11) & Notifications (FR5, FR10) ---

  router.get("/realtime/negotiate", (_req, res) => {
    const configured = Boolean(process.env.WEBPUBSUB_CONNECTION_STRING);
    return res.json({
      mode: configured ? "webpubsub" : "polling-fallback",
      pollIntervalSeconds: 300,
    });
  });

  router.post(
    "/schools/:id/broadcast",
    authRateLimiter,
    requireAuth,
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

  router.post("/webhooks/whatsapp", (req, res) => {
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
    (req: AuthenticatedRequest, res) => {
      const sub = res.locals.body as z.infer<
        typeof PushSubscriptionBodySchema
      >;
      const existing = pushSubscriptionsByUser.get(req.user!.id) ?? [];
      const deduped = existing.filter((item) => item.endpoint !== sub.endpoint);
      pushSubscriptionsByUser.set(req.user!.id, [...deduped, sub]);
      return res.status(201).json({ saved: true, endpoint: sub.endpoint });
    },
  );

  router.get(
    "/me/report",
    authRateLimiter,
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const week =
        typeof req.query.week === "string" ? req.query.week : "current";
      const threshold = getPersonalThreshold(req.user!.id);
      return res.json({
        week,
        generatedAt: new Date().toISOString(),
        averageAqi: 72,
        worstDay: { date: "2026-12-01", aqi: 112, category: "sensitive" },
        checkinCount: threshold.nSamples,
        disclaimer:
          "Laporan ini bersifat informatif dan bukan alat diagnosis medis. Konsultasikan ke tenaga kesehatan bila mengalami gejala berat.",
      });
    },
  );

  router.post("/webhooks/clerk", async (req, res) => {
    const event = req.body as {
      type?: string;
      data?: { id?: string; email_addresses?: Array<{ email_address?: string }>; first_name?: string };
    };
    if (event?.type === "user.created" && event.data?.id) {
      const email = event.data.email_addresses?.[0]?.email_address;
      await ensureUserByClerkId(event.data.id, email, event.data.first_name);
    }
    return res.status(200).json({ received: true });
  });

  return router;
}

export const v1Router = createV1Router();
