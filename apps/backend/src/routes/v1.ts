import { Router } from "express";
import {
  AqiHistoryQuerySchema,
  type AqiHistoryResponse,
  CreateFavoriteSchema,
  CurrentAqiQuerySchema,
  type CurrentAqiResponse,
  type FavoritesResponse,
  fixtures,
  type ForecastResponse,
  type HealthResponse,
  IdParamSchema,
  type LocationAqiResponse,
  LocationIdParamSchema,
  LocationSearchQuerySchema,
  type LocationSearchResponse,
  RecommendationQuerySchema,
  type RecommendationResponse,
  type UpdateProfile,
  UpdateProfileSchema,
} from "@atmoguard/shared";
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  type TokenVerifier,
} from "../middleware/auth";
import {
  sendError,
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validate";
import { cache, cacheKeys } from "../services/cache";
import {
  addFavorite,
  getFavorites,
  getProfile,
  removeFavorite,
  updateProfile,
} from "../services/meService";

const KNOWN_LOCATIONS = [
  fixtures.fixtureLocationYogyakarta,
  fixtures.fixtureLocationPalangkaraya,
];

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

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
    (_req, res) => {
      const { q, limit } = res.locals.query as { q: string; limit: number };
      const needle = q.toLowerCase();
      const results = KNOWN_LOCATIONS.filter(
        (loc) =>
          loc.name.toLowerCase().includes(needle) ||
          loc.province.toLowerCase().includes(needle),
      ).slice(0, limit);

      const body: LocationSearchResponse = { results };
      res.json(body);
    },
  );

  router.get(
    "/aqi/current",
    validateQuery(CurrentAqiQuerySchema),
    (_req, res) => {
      const { lat, lon } = res.locals.query as { lat: number; lon: number };
      let nearest = KNOWN_LOCATIONS[0];
      let minDistance = haversineKm(
        lat,
        lon,
        nearest.latitude,
        nearest.longitude,
      );

      for (const loc of KNOWN_LOCATIONS.slice(1)) {
        const dist = haversineKm(lat, lon, loc.latitude, loc.longitude);
        if (dist < minDistance) {
          nearest = loc;
          minDistance = dist;
        }
      }

      const body: CurrentAqiResponse = {
        location: nearest,
        distanceKm: minDistance,
        reading: {
          ...fixtures.fixtureCurrentAqi.reading,
          locationId: nearest.id,
        },
      };
      res.json(body);
    },
  );

  router.get(
    "/aqi/locations/:id",
    validateParams(IdParamSchema),
    (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const cached = cache.get<LocationAqiResponse>(cacheKeys.aqiLatest(id));
      if (cached) {
        return res.json(cached);
      }

      const location = KNOWN_LOCATIONS.find((loc) => loc.id === id);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }

      const body: LocationAqiResponse = {
        location,
        reading: {
          ...fixtures.fixtureLocationAqi.reading,
          locationId: location.id,
        },
      };
      cache.set(cacheKeys.aqiLatest(id), body, 600);
      return res.json(body);
    },
  );

  router.get(
    "/aqi/locations/:id/history",
    validateParams(IdParamSchema),
    validateQuery(AqiHistoryQuerySchema),
    (_req, res) => {
      const { id } = res.locals.params as { id: number };
      const { hours } = res.locals.query as { hours: number };
      const location = KNOWN_LOCATIONS.find((loc) => loc.id === id);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const body: AqiHistoryResponse = {
        locationId: id,
        points: fixtures.fixtureAqiHistory.points.slice(-hours),
      };
      return res.json(body);
    },
  );

  router.get(
    "/forecast/:locationId",
    validateParams(LocationIdParamSchema),
    (_req, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const cached = cache.get<ForecastResponse>(
        cacheKeys.aqiForecast(locationId),
      );
      if (cached) {
        return res.json(cached);
      }

      const location = KNOWN_LOCATIONS.find((loc) => loc.id === locationId);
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
    (_req, res) => {
      const { locationId } = res.locals.params as { locationId: number };
      const location = KNOWN_LOCATIONS.find((loc) => loc.id === locationId);
      if (!location) {
        return sendError(res, 404, "NOT_FOUND", "Lokasi tidak ditemukan");
      }
      const body: RecommendationResponse = fixtures.fixtureRecommendation;
      return res.json(body);
    },
  );

  // --- Authenticated /me endpoints ---

  router.get("/me/profile", requireAuth, (req: AuthenticatedRequest, res) => {
    const profile = getProfile(req.user!.id);
    return res.json(profile);
  });

  router.patch(
    "/me/profile",
    requireAuth,
    validateBody(UpdateProfileSchema),
    (req: AuthenticatedRequest, res) => {
      const patch = res.locals.body as UpdateProfile;
      const updated = updateProfile(req.user!.id, patch);
      return res.json(updated);
    },
  );

  router.get(
    "/me/favorites",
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
    requireAuth,
    validateBody(CreateFavoriteSchema),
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

  return router;
}

export const v1Router = createV1Router();
