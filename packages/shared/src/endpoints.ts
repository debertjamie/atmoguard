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
  weeklyReport: {
    method: "GET",
    path: "/api/v1/me/report",
    auth: "required",
    response: s.WeeklyReportResponseSchema,
  },
  realtimeNegotiate: {
    method: "GET",
    path: "/api/v1/realtime/negotiate",
    auth: "optional",
    response: s.RealtimeNegotiateResponseSchema,
  },
  requestReportUploadUrl: {
    method: "POST",
    path: "/api/v1/reports/upload-url",
    auth: "required",
    response: s.ReportUploadUrlResponseSchema,
  },
  createReport: {
    method: "POST",
    path: "/api/v1/reports",
    auth: "required",
    body: s.CreateCitizenReportBodySchema,
    response: s.CitizenReportSchema,
  },
  listReports: {
    method: "GET",
    path: "/api/v1/reports",
    auth: "none",
    query: s.ReportsBboxQuerySchema,
    response: s.ReportsListResponseSchema,
  },
  listFamily: {
    method: "GET",
    path: "/api/v1/me/family",
    auth: "required",
    response: s.FamilyListResponseSchema,
  },
  addFamilyMember: {
    method: "POST",
    path: "/api/v1/me/family",
    auth: "required",
    body: s.AddFamilyMemberBodySchema,
    response: s.FamilyMemberSchema,
  },
  removeFamilyMember: {
    method: "DELETE",
    path: "/api/v1/me/family/:id",
    auth: "required",
    params: IdParam("id"),
    response: null,
  },
  listShelters: {
    method: "GET",
    path: "/api/v1/shelters",
    auth: "none",
    query: s.CurrentAqiQuerySchema,
    response: s.SheltersResponseSchema,
  },
} as const satisfies Record<string, EndpointDef>;

export type EndpointName = keyof typeof endpoints;

/** Tipe respons sukses untuk sebuah endpoint `ResponseOf<"currentAqi">` */
export type ResponseOf<N extends EndpointName> =
  (typeof endpoints)[N]["response"] extends z.ZodType
    ? z.infer<(typeof endpoints)[N]["response"]>
    : void;
