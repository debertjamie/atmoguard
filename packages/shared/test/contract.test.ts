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
