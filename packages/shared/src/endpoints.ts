import { z } from "zod";
import * as s from "./schemas";

type Auth = "none" | "optional" | "required";

export interface EndpointDef {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: `/api/v1/${string}`;
  auth: Auth;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response: z.ZodType | null;
}

const IdParam = <K extends string>(name: K) =>
  z.object({ [name]: z.coerce.number().int().positive() } as Record<
    K,
    z.ZodCoercedNumber
  >);

export const endpoints = {
  health: {
    method: "GET",
    path: "/api/v1/health",
    auth: "none",
    response: s.HealthResponseSchema,
  },
  searchLocations: {
    method: "GET",
    path: "/api/v1/locations/search",
    auth: "none",
    query: s.LocationSearchQuerySchema,
    response: s.LocationSearchResponseSchema,
  },
  currentAqi: {
    method: "GET",
    path: "/api/v1/aqi/current",
    auth: "none",
    query: s.CurrentAqiQuerySchema,
    response: s.CurrentAqiResponseSchema,
  },
  locationAqi: {
    method: "GET",
    path: "/api/v1/aqi/locations/:id",
    auth: "none",
    params: IdParam("id"),
    response: s.LocationAqiResponseSchema,
  },
  aqiHistory: {
    method: "GET",
    path: "/api/v1/aqi/locations/:id/history",
    auth: "none",
    params: IdParam("id"),
    query: s.AqiHistoryQuerySchema,
    response: s.AqiHistoryResponseSchema,
  },
  forecast: {
    method: "GET",
    path: "/api/v1/forecast/:locationId",
    auth: "none",
    params: IdParam("locationId"),
    response: s.ForecastResponseSchema,
  },
  recommendation: {
    method: "GET",
    path: "/api/v1/recommendations/:locationId",
    auth: "optional",
    params: IdParam("locationId"),
    query: s.RecommendationQuerySchema,
    response: s.RecommendationResponseSchema,
  },
  getProfile: {
    method: "GET",
    path: "/api/v1/me/profile",
    auth: "required",
    response: s.ProfileSchema,
  },
  updateProfile: {
    method: "PATCH",
    path: "/api/v1/me/profile",
    auth: "required",
    body: s.UpdateProfileBodySchema,
    response: s.ProfileSchema,
  },
  listFavorites: {
    method: "GET",
    path: "/api/v1/me/favorites",
    auth: "required",
    response: s.FavoritesResponseSchema,
  },
  addFavorite: {
    method: "POST",
    path: "/api/v1/me/favorites",
    auth: "required",
    body: s.AddFavoriteBodySchema,
    response: s.FavoriteSchema,
  },
  removeFavorite: {
    method: "DELETE",
    path: "/api/v1/me/favorites/:locationId",
    auth: "required",
    params: IdParam("locationId"),
    response: null, // 204 No Content
  },
  listFamily: {
    method: "GET",
    path: "/api/v1/me/family",
    auth: "required",
    response: s.FamilyMembersResponseSchema,
  },
  /** 201, 404 jika kota tidak ada, 400 jika sudah MAX_FAMILY_MEMBERS anggota */
  addFamilyMember: {
    method: "POST",
    path: "/api/v1/me/family",
    auth: "required",
    body: s.FamilyMemberBodySchema,
    response: s.FamilyMemberSchema,
  },
  /** 404 jika anggota bukan milik akun ini */
  updateFamilyMember: {
    method: "PATCH",
    path: "/api/v1/me/family/:id",
    auth: "required",
    params: IdParam("id"),
    body: s.UpdateFamilyMemberBodySchema,
    response: s.FamilyMemberSchema,
  },
  removeFamilyMember: {
    method: "DELETE",
    path: "/api/v1/me/family/:id",
    auth: "required",
    params: IdParam("id"),
    response: null, // 204 No Content
  },
  exportMe: {
    method: "GET",
    path: "/api/v1/me/export",
    auth: "required",
    response: s.UserExportResponseSchema,
  },
  deleteMe: {
    method: "DELETE",
    path: "/api/v1/me",
    auth: "required",
    response: s.DeleteAccountResponseSchema,
  },
  haze: {
    method: "GET",
    path: "/api/v1/haze",
    auth: "none",
    query: s.CurrentAqiQuerySchema,
    response: s.HazeResponseSchema,
  },
  plan: {
    method: "GET",
    path: "/api/v1/plan/:locationId",
    auth: "optional",
    params: IdParam("locationId"),
    query: s.PlanQuerySchema,
    response: s.PlanResponseSchema,
  },
  createCheckin: {
    method: "POST",
    path: "/api/v1/me/checkins",
    auth: "required",
    body: s.CreateCheckinSchema,
    response: s.CheckinRecordSchema,
  },
  personalThreshold: {
    method: "GET",
    path: "/api/v1/me/threshold",
    auth: "required",
    response: s.PersonalThresholdResponseSchema,
  },
  schoolStatus: {
    method: "GET",
    path: "/api/v1/schools/:id/status",
    auth: "none",
    params: IdParam("id"),
    response: s.SchoolStatusResponseSchema,
  },
  pushSubscriptions: {
    method: "POST",
    path: "/api/v1/me/push-subscriptions",
    auth: "required",
    body: s.PushSubscriptionBodySchema,
    response: s.PushSubscriptionResponseSchema,
  },
  deletePushSubscription: {
    method: "DELETE",
    path: "/api/v1/me/push-subscriptions",
    auth: "required",
    body: s.DeletePushSubscriptionBodySchema,
    response: null, // 204 No Content
  },
  pushPublicKey: {
    method: "GET",
    path: "/api/v1/push/public-key",
    auth: "none",
    response: s.PushPublicKeyResponseSchema,
  },
  weeklyReport: {
    method: "GET",
    path: "/api/v1/me/report",
    auth: "required",
    query: s.WeeklyReportQuerySchema,
    response: s.WeeklyReportResponseSchema,
  },
  realtimeNegotiate: {
    method: "GET",
    path: "/api/v1/realtime/negotiate",
    auth: "optional",
    response: s.RealtimeNegotiateResponseSchema,
  },
  listShelters: {
    method: "GET",
    path: "/api/v1/shelters",
    auth: "none",
    query: s.CurrentAqiQuerySchema,
    response: s.SheltersResponseSchema,
  },
  createReport: {
    method: "POST",
    path: "/api/v1/reports",
    auth: "required",
    body: s.CreateReportBodySchema,
    response: s.CitizenReportSchema,
  },
  /** Laporan terverifikasi 24 jam terakhir dalam radius 50 km. */
  nearbyReports: {
    method: "GET",
    path: "/api/v1/reports",
    auth: "none",
    query: s.CurrentAqiQuerySchema,
    response: s.NearbyReportsResponseSchema,
  },
  adminListReports: {
    method: "GET",
    path: "/api/v1/admin/reports",
    auth: "required",
    query: s.AdminReportsQuerySchema,
    response: s.AdminReportsResponseSchema,
  },
  adminReviewReport: {
    method: "PATCH",
    path: "/api/v1/admin/reports/:id",
    auth: "required",
    params: IdParam("id"),
    body: s.ReviewReportBodySchema,
    response: s.CitizenReportSchema,
  },
  adminListShelters: {
    method: "GET",
    path: "/api/v1/admin/shelters",
    auth: "required",
    response: s.AdminSheltersResponseSchema,
  },
  adminCreateShelter: {
    method: "POST",
    path: "/api/v1/admin/shelters",
    auth: "required",
    body: s.ShelterBodySchema,
    response: s.ShelterSchema,
  },
  adminUpdateShelter: {
    method: "PATCH",
    path: "/api/v1/admin/shelters/:id",
    auth: "required",
    params: IdParam("id"),
    body: s.ShelterBodySchema.partial(),
    response: s.ShelterSchema,
  },
  adminDeleteShelter: {
    method: "DELETE",
    path: "/api/v1/admin/shelters/:id",
    auth: "required",
    params: IdParam("id"),
    response: null, // 204 No Content
  },
  adminSources: {
    method: "GET",
    path: "/api/v1/admin/sources",
    auth: "required",
    response: s.AdminSourcesResponseSchema,
  },
  adminIngest: {
    method: "POST",
    path: "/api/v1/admin/ingest",
    auth: "required",
    response: s.IngestionRunSchema,
  },
} as const satisfies Record<string, EndpointDef>;

export type EndpointName = keyof typeof endpoints;

/** Tipe respons sukses untuk sebuah endpoint `ResponseOf<"currentAqi">` */
export type ResponseOf<N extends EndpointName> =
  (typeof endpoints)[N]["response"] extends z.ZodType
    ? z.infer<(typeof endpoints)[N]["response"]>
    : void;
