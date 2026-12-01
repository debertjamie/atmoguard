import test from "node:test";
import assert from "node:assert/strict";
import {
  aqiInfo,
  calculateIspuFromPm25,
  calculateUsAqiFromPm25,
  categoryForAqi,
  categoryForIspu,
  CurrentAqiResponseSchema,
  fixtures,
  ForecastResponseSchema,
  HazeResponseSchema,
  LocationSearchQuerySchema,
  PersonalThresholdResponseSchema,
  PlanResponseSchema,
  ProfileSchema,
  RecommendationResponseSchema,
  SchoolStatusResponseSchema,
} from "./index";

test("categoryForAqi maps thresholds accurately", () => {
  assert.equal(categoryForAqi(25), "good");
  assert.equal(categoryForAqi(50), "good");
  assert.equal(categoryForAqi(70), "moderate");
  assert.equal(categoryForAqi(120), "sensitive");
  assert.equal(categoryForAqi(175), "unhealthy");
  assert.equal(categoryForAqi(250), "hazardous");
});

test("aqiInfo returns label and color matching category", () => {
  const info = aqiInfo(70);
  assert.equal(info.category, "moderate");
  assert.equal(info.shortLabel, "Moderate");
  assert.equal(info.color, "#FBC500");
});

test("calculateUsAqiFromPm25 and calculateIspuFromPm25 compute valid indices", () => {
  const usAqi = calculateUsAqiFromPm25(21);
  assert.ok(usAqi >= 51 && usAqi <= 100);

  const ispu = calculateIspuFromPm25(21);
  assert.ok(ispu >= 51 && ispu <= 100);
  assert.equal(categoryForIspu(ispu), "sedang");
});

test("LocationSearchQuerySchema applies defaults and rejects empty query", () => {
  const valid = LocationSearchQuerySchema.safeParse({ q: "Yogya" });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.limit, 10);
  }

  const invalid = LocationSearchQuerySchema.safeParse({ q: "   " });
  assert.equal(invalid.success, false);
});

test("fixtures conform to their Zod schemas", () => {
  assert.equal(
    CurrentAqiResponseSchema.safeParse(fixtures.fixtureCurrentAqi).success,
    true,
  );
  assert.equal(
    ForecastResponseSchema.safeParse(fixtures.fixtureForecast).success,
    true,
  );
  assert.equal(
    RecommendationResponseSchema.safeParse(fixtures.fixtureRecommendation).success,
    true,
  );
  assert.equal(ProfileSchema.safeParse(fixtures.fixtureProfile).success, true);
  assert.equal(HazeResponseSchema.safeParse(fixtures.fixtureHaze).success, true);
  assert.equal(PlanResponseSchema.safeParse(fixtures.fixturePlan).success, true);
  assert.equal(
    PersonalThresholdResponseSchema.safeParse(fixtures.fixturePersonalThreshold)
      .success,
    true,
  );
  assert.equal(
    SchoolStatusResponseSchema.safeParse(fixtures.fixtureSchoolStatus).success,
    true,
  );
});
