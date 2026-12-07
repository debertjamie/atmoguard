import { describe, expect, it } from "vitest";
import {
  categoryForAqi,
  categoryForIspu,
  endpoints,
  fixtures,
  CurrentAqiResponseSchema,
  FavoritesResponseSchema,
  ForecastResponseSchema,
  LocationSearchQuerySchema,
  LocationSearchResponseSchema,
  NearbyReportSchema,
  ShelterBodySchema,
  ProfileSchema,
  RecommendationQuerySchema,
  RecommendationResponseSchema,
  UpdateProfileBodySchema,
} from "../src";

describe("fixtures match the contract", () => {
  it.each([
    ["currentAqi", CurrentAqiResponseSchema, fixtures.fixtureCurrentAqi],
    ["search", LocationSearchResponseSchema, fixtures.fixtureSearch],
    ["forecast", ForecastResponseSchema, fixtures.fixtureForecast],
    [
      "recommendation",
      RecommendationResponseSchema,
      fixtures.fixtureRecommendation,
    ],
    ["profile", ProfileSchema, fixtures.fixtureProfile],
    ["favorites", FavoritesResponseSchema, fixtures.fixtureFavorites],
  ] as const)("%s", (_name, schema, data) => {
    expect(schema.safeParse(data).success).toBe(true);
  });
});

describe("category boundaries", () => {
  it("US AQI", () => {
    expect(
      [0, 50, 51, 100, 101, 150, 151, 200, 201].map(categoryForAqi),
    ).toEqual([
      "good",
      "good",
      "moderate",
      "moderate",
      "sensitive",
      "sensitive",
      "unhealthy",
      "unhealthy",
      "hazardous",
    ]);
  });
  it("ISPU", () => {
    expect([50, 51, 100, 101, 200, 201, 300, 301].map(categoryForIspu)).toEqual(
      [
        "baik",
        "sedang",
        "sedang",
        "tidak_sehat",
        "tidak_sehat",
        "sangat_tidak_sehat",
        "sangat_tidak_sehat",
        "berbahaya",
      ],
    );
  });
});

describe("request parsing", () => {
  it("coerces query strings and applies defaults", () => {
    expect(LocationSearchQuerySchema.parse({ q: " jak " })).toEqual({
      q: "jak",
      limit: 8,
    });
    expect(() => LocationSearchQuerySchema.parse({ q: "j" })).toThrow();
  });
  it("parses comma-separated conditions", () => {
    expect(
      RecommendationQuerySchema.parse({ conditions: "asthma,elderly" })
        .conditions,
    ).toEqual(["asthma", "elderly"]);
    expect(RecommendationQuerySchema.parse({}).conditions).toEqual([]);
    expect(() =>
      RecommendationQuerySchema.parse({ conditions: "flu" }),
    ).toThrow();
  });
  it("validates profile updates like the onboarding screen", () => {
    expect(UpdateProfileBodySchema.safeParse({}).success).toBe(false);
    expect(
      UpdateProfileBodySchema.safeParse({ threshold: "unhealthy" }).success,
    ).toBe(true);
    expect(
      UpdateProfileBodySchema.safeParse({ prefs: { weekly: true } }).success,
    ).toBe(true);
    expect(
      UpdateProfileBodySchema.safeParse({ conditions: ["none"] }).success,
    ).toBe(true);
    expect(
      UpdateProfileBodySchema.safeParse({ conditions: ["none", "asthma"] })
        .success,
    ).toBe(false);
    expect(UpdateProfileBodySchema.safeParse({ conditions: [] }).success).toBe(
      false,
    );
  });
  it("coerces path params", () => {
    expect(endpoints.locationAqi.params.parse({ id: "3" })).toEqual({ id: 3 });
    expect(() => endpoints.locationAqi.params.parse({ id: "abc" })).toThrow();
  });
});

describe("citizen reports", () => {
  const report = {
    id: 1,
    lat: -6.2,
    lon: 106.8,
    haze: "thick",
    visibility: "reduced",
    burningSmell: true,
    note: "di rumah",
    reportedAt: "2026-12-07T01:00:00Z",
    status: "verified",
  };

  it("public reports hide the exact point and the note", () => {
    const parsed = NearbyReportSchema.parse({ ...report, distanceKm: 3 });
    expect(parsed).not.toHaveProperty("lat");
    expect(parsed).not.toHaveProperty("note");
  });

  it("shelter body rejects coordinates out of range", () => {
    const body = { name: "Posko", type: "shelter", lat: -95, lon: 106.8, hours: null, activeDuringHaze: true };
    expect(ShelterBodySchema.safeParse(body).success).toBe(false);
    expect(ShelterBodySchema.safeParse({ ...body, lat: -6.2 }).success).toBe(true);
  });
});
