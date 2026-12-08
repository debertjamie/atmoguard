import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import {
  AdminReportsResponseSchema,
  AdminSheltersResponseSchema,
  AdminSourcesResponseSchema,
  ApiErrorSchema,
  AqiReadingSchema,
  CheckinRecordSchema,
  CitizenReportSchema,
  CurrentAqiResponseSchema,
  DeleteAccountResponseSchema,
  FavoriteSchema,
  FavoritesResponseSchema,
  fixtures,
  ForecastResponseSchema,
  HazeResponseSchema,
  HealthResponseSchema,
  LocationSearchResponseSchema,
  NearbyReportsResponseSchema,
  PersonalThresholdResponseSchema,
  PlanResponseSchema,
  ProfileSchema,
  RecommendationResponseSchema,
  SheltersResponseSchema,
  ShelterSchema,
  UserExportResponseSchema,
  WeeklyReportResponseSchema,
  type WeeklyReportResponse,
  adviceForCategory,
  schoolDecision,
  windowStatus,
} from "@atmoguard/shared";
import { createApp } from "./app";
import { buildFirmsUrl, ingestFirms, parseFirmsCsv } from "./ingestion/firms";
import {
  forecastFromRows,
  getIngestedForecast,
  getIngestedReading,
  ingestLocation,
  ingestLocations,
  resetIngestionStoreForTest,
} from "./ingestion/openMeteo";
import { resetCheckinStoreForTest } from "./services/checkinService";
import { profileFromRow, resetMeStoreForTest } from "./services/meService";
import { resetCommunityStoreForTest } from "./services/communityService";
import { resetFamilyStoreForTest } from "./services/familyService";
import { resetRateLimitsForTest } from "./middleware/rateLimit";
import { resetPushStoreForTest, runAirAlerts, type StoredSubscription } from "./services/pushService";
import { bearingDeg, buildHazeEvents, compassName, parsePoint, windCarriesToward } from "./services/hazeService";

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  resetMeStoreForTest();
  resetCheckinStoreForTest();
  resetIngestionStoreForTest();
  resetPushStoreForTest();
  resetCommunityStoreForTest();
  resetFamilyStoreForTest();
  resetRateLimitsForTest();
  const app = createApp({
    verifyToken: async (token) => {
      if (token === "valid-token") {
        return { id: "user-123", email: "aufa@example.com", role: "user" };
      }
      if (token === "admin-token") {
        return { id: "sys-admin", email: "admin@example.com", role: "admin" };
      }
      return null;
    },
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test("GET /api/v1/health returns valid HealthResponse", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(HealthResponseSchema.safeParse(json).success, true);
  });
});

test("GET /api/v1/locations/search validates query and returns matching cities", async () => {
  await withServer(async (baseUrl) => {
    const badRes = await fetch(`${baseUrl}/api/v1/locations/search?q=`);
    assert.equal(badRes.status, 400);
    const badJson = await badRes.json();
    assert.equal(ApiErrorSchema.safeParse(badJson).success, true);

    const okRes = await fetch(`${baseUrl}/api/v1/locations/search?q=jakarta`);
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    const parsed = LocationSearchResponseSchema.safeParse(okJson);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.results[0]?.slug, "jakarta-barat");
    }
  });
});

test("GET /api/v1/aqi/current returns nearest location and validates coords", async () => {
  await withServer(async (baseUrl) => {
    const badRes = await fetch(`${baseUrl}/api/v1/aqi/current?lat=999&lon=110`);
    assert.equal(badRes.status, 400);

    const okRes = await fetch(
      `${baseUrl}/api/v1/aqi/current?lat=-6.16&lon=106.76`,
    );
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(CurrentAqiResponseSchema.safeParse(okJson).success, true);
  });
});

test("GET /api/v1/forecast/:locationId and /recommendations/:locationId return valid contracts", async () => {
  await withServer(async (baseUrl) => {
    const forecastRes = await fetch(`${baseUrl}/api/v1/forecast/1`);
    assert.equal(forecastRes.status, 200);
    assert.equal(
      ForecastResponseSchema.safeParse(await forecastRes.json()).success,
      true,
    );

    const recoRes = await fetch(`${baseUrl}/api/v1/recommendations/1`);
    assert.equal(recoRes.status, 200);
    assert.equal(
      RecommendationResponseSchema.safeParse(await recoRes.json()).success,
      true,
    );

    const missingRes = await fetch(`${baseUrl}/api/v1/forecast/999`);
    assert.equal(missingRes.status, 404);
  });
});

test("Protected /me/profile requires auth and supports GET and PATCH", async () => {
  await withServer(async (baseUrl) => {
    const unauthRes = await fetch(`${baseUrl}/api/v1/me/profile`);
    assert.equal(unauthRes.status, 401);

    const getRes = await fetch(`${baseUrl}/api/v1/me/profile`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(getRes.status, 200);
    assert.equal(
      ProfileSchema.safeParse(await getRes.json()).success,
      true,
    );

    const patchRes = await fetch(`${baseUrl}/api/v1/me/profile`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        conditions: ["asthma"],
        threshold: "moderate",
        prefs: { weekly: true },
      }),
    });
    assert.equal(patchRes.status, 200);
    const updated = await patchRes.json();
    assert.deepEqual(updated.conditions, ["asthma"]);
    assert.equal(updated.threshold, "moderate");
    assert.equal(updated.prefs.weekly, true);
  });
});

test("Protected /me/favorites supports CRUD and 409 conflict", async () => {
  await withServer(async (baseUrl) => {
    const headers = {
      Authorization: "Bearer valid-token",
      "Content-Type": "application/json",
    };

    const createRes = await fetch(`${baseUrl}/api/v1/me/favorites`, {
      method: "POST",
      headers,
      body: JSON.stringify({ locationId: 1 }),
    });
    assert.equal(createRes.status, 201);
    assert.equal(
      FavoriteSchema.safeParse(await createRes.json()).success,
      true,
    );

    const conflictRes = await fetch(`${baseUrl}/api/v1/me/favorites`, {
      method: "POST",
      headers,
      body: JSON.stringify({ locationId: 1 }),
    });
    assert.equal(conflictRes.status, 409);

    const listRes = await fetch(`${baseUrl}/api/v1/me/favorites`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(FavoritesResponseSchema.safeParse(listJson).success, true);
    assert.equal(listJson.favorites.length, 1);

    const delRes = await fetch(`${baseUrl}/api/v1/me/favorites/1`, {
      method: "DELETE",
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(delRes.status, 204);
  });
});

test("Sprint 3 endpoints (/haze, /plan, /schools/:id/status) return valid contracts and edge cache headers", async () => {
  await withServer(async (baseUrl) => {
    const hazeRes = await fetch(`${baseUrl}/api/v1/haze?lat=-2.21&lon=113.91`);
    assert.equal(hazeRes.status, 200);
    assert.match(hazeRes.headers.get("cache-control") ?? "", /s-maxage=300/);
    assert.equal(HazeResponseSchema.safeParse(await hazeRes.json()).success, true);

    const planRes = await fetch(`${baseUrl}/api/v1/plan/1`);
    assert.equal(planRes.status, 200);
    assert.equal(PlanResponseSchema.safeParse(await planRes.json()).success, true);

    // Sekolah hanya ada di tabel organizations, jadi tanpa database tidak ada sekolah.
    const schoolRes = await fetch(`${baseUrl}/api/v1/schools/1/status`);
    assert.equal(schoolRes.status, 404);
  });
});

test("Haze: hotspots near the city are grouped, named by direction, and checked against the wind", () => {
  const city = { lat: -2.21, lon: 113.91 };
  // EWKB hex dari PostgREST untuk SRID=4326;POINT(114.25 -2.65)
  const hex = Buffer.alloc(25);
  hex.writeUInt8(1, 0);
  hex.writeUInt32LE(0x20000001, 1);
  hex.writeUInt32LE(4326, 5);
  hex.writeDoubleLE(114.25, 9);
  hex.writeDoubleLE(-2.65, 17);
  assert.deepEqual(parsePoint(hex.toString("hex")), { lat: -2.65, lon: 114.25 });
  assert.deepEqual(parsePoint({ type: "Point", coordinates: [114.25, -2.65] }), { lat: -2.65, lon: 114.25 });
  assert.equal(parsePoint("bukan-hex"), null);

  assert.equal(compassName(bearingDeg(city, { lat: -2.65, lon: 114.25 })), "tenggara");

  const fire = { lat: -2.65, lon: 114.25 };
  // Angin dari tenggara (135°) bertiup ke barat laut, menuju kota.
  assert.equal(windCarriesToward(fire, city, { speedKmh: 15, directionDeg: 140 }), true);
  assert.equal(windCarriesToward(fire, city, { speedKmh: 15, directionDeg: 320 }), false);
  assert.equal(windCarriesToward(fire, city, { speedKmh: 0.2, directionDeg: 140 }), false);

  const at = "2026-12-08T06:00:00.000Z";
  // Kelompok besar di tenggara: 5 titik, total 60 MW.
  const big = [0, 1, 2, 3, 4].map((i) => ({
    lat: -2.65 - i * 0.005,
    lon: 114.25 + i * 0.005,
    detectedAt: i === 4 ? "2026-12-08T07:00:00.000Z" : at,
    frp: 12,
  }));
  const events = buildHazeEvents(
    city,
    [
      ...big,
      { lat: -1.9, lon: 113.9, detectedAt: at, frp: 3 }, // kecil tapi lebih dekat
      ...[0, 1, 2, 3, 4].map((i) => ({ lat: -1.1 - i * 0.01, lon: 113.9, detectedAt: at, frp: 2 })), // 5 titik, hanya 10 MW
      { lat: 3, lon: 100, detectedAt: at, frp: 100 }, // di luar 300 km
    ],
    { speedKmh: 15, directionDeg: 140 },
  );
  assert.equal(HazeResponseSchema.safeParse({ ...city, events }).success, true);
  assert.equal(events.length, 3);
  // Kelompok besar tampil pertama walau bukan yang terdekat.
  assert.equal(events[0]!.large, true);
  assert.equal(events[0]!.hotspotCount, 5);
  assert.equal(events[0]!.direction, "tenggara");
  assert.equal(events[0]!.windToward, true);
  assert.equal(events[0]!.detectedAt, "2026-12-08T07:00:00.000Z");
  assert.match(events[0]!.summary, /Asap mungkin sampai/);
  assert.equal(events[1]!.large, false);
  assert.equal(events[1]!.direction, "utara");
  assert.match(events[1]!.summary, /Titik api kecil/);
  assert.equal(events[2]!.large, false); // FRP terlalu kecil
  assert.equal(buildHazeEvents(city, big, null)[0]!.windToward, null);
});

test("Advice rules: plan windows and school decisions follow AQI bands", () => {
  assert.equal(windowStatus(80).status, "safe");
  assert.equal(windowStatus(120).status, "caution");
  assert.equal(windowStatus(180).status, "avoid");
  assert.equal(schoolDecision(90).status, "boleh");
  assert.equal(schoolDecision(140).status, "batasi");
  assert.equal(schoolDecision(220).status, "pindah_ke_dalam");
  assert.equal(adviceForCategory("good").mask, null);
  assert.ok(adviceForCategory("unhealthy").mask);
});

test("Protected /me/checkins supports idempotency and updates /me/threshold sample count", async () => {
  await withServer(async (baseUrl) => {
    const headers = {
      Authorization: "Bearer valid-token",
      "Content-Type": "application/json",
    };

    const payload = {
      locationId: 1,
      symptoms: ["sesak"],
      inhalerUsed: true,
      idempotencyKey: "offline-sync-001",
    };
    // Paparan PM2.5 dihitung dari data kota itu, bukan angka tetap.
    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    await ingestLocation(
      fixtures.fixtureLocations.find((l) => l.id === 1)!,
      openMeteoFetch({ current: { time: omTime(hour), us_aqi: 110, pm2_5: 40 } }),
    );

    const firstRes = await fetch(`${baseUrl}/api/v1/me/checkins`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    assert.equal(firstRes.status, 201);
    const firstJson = await firstRes.json();
    assert.equal(CheckinRecordSchema.safeParse(firstJson).success, true);
    assert.equal(firstJson.exposurePm2524h, 40);

    const retryRes = await fetch(`${baseUrl}/api/v1/me/checkins`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    assert.equal(retryRes.status, 200);
    const retryJson = await retryRes.json();
    assert.equal(retryJson.id, firstJson.id);

    const thresholdRes = await fetch(`${baseUrl}/api/v1/me/threshold`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(thresholdRes.status, 200);
    const thresholdJson = await thresholdRes.json();
    assert.equal(
      PersonalThresholdResponseSchema.safeParse(thresholdJson).success,
      true,
    );
    assert.equal(thresholdJson.nSamples, 1);
    // Belum ada batas dari model, jadi yang dipakai batas umum.
    assert.equal(thresholdJson.isPersonalized, false);
    assert.equal(thresholdJson.pm25Threshold, 35.4);

    const otherUser = await fetch(`${baseUrl}/api/v1/me/threshold`, {
      headers: { Authorization: "Bearer admin-token" },
    });
    assert.equal((await otherUser.json()).nSamples, 0);
  });
});

test("Protected /me/push-subscriptions, /me/report, and /webhooks/clerk work as expected", async () => {
  await withServer(async (baseUrl) => {
    const pushRes = await fetch(`${baseUrl}/api/v1/me/push-subscriptions`, {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        endpoint: "https://fcm.googleapis.com/fcm/send/example-sub",
        keys: { p256dh: "key-p256dh", auth: "key-auth" },
        locationId: 1,
        threshold: "sensitive",
      }),
    });
    assert.equal(pushRes.status, 201);

    const reportRes = await fetch(`${baseUrl}/api/v1/me/report?locationId=1`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(reportRes.status, 200);
    const reportJson = WeeklyReportResponseSchema.parse(await reportRes.json());
    assert.match(reportJson.disclaimer, /bukan alat diagnosis/i);

    const webhookRes = await fetch(`${baseUrl}/api/v1/webhooks/clerk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "user.created", data: { id: "user_1" } }),
    });
    assert.equal(webhookRes.status, 401);
  });
});

/** Jam UTC dalam format Open-Meteo (tanpa "Z"). */
function omTime(ms: number) {
  return new Date(ms).toISOString().slice(0, 16);
}

function openMeteoFetch(body: unknown): typeof fetch {
  return async () =>
    new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

test("Open-Meteo ingestion populates live reading/forecast and admin endpoints enforce RBAC", async () => {
  await withServer(async (baseUrl) => {
    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const mockFetch = openMeteoFetch({
      current: {
        time: omTime(hour),
        us_aqi: 88,
        pm2_5: 29.4,
        pm10: 55.0,
        ozone: 41.0,
        nitrogen_dioxide: 22.0,
        sulphur_dioxide: 5.0,
        carbon_monoxide: 450.0,
      },
      hourly: {
        // Satu jam yang sudah lewat, jam ini, jam berikutnya, dan satu jam tanpa data.
        time: [omTime(hour - 3_600_000), omTime(hour), omTime(hour + 3_600_000), omTime(hour + 7_200_000)],
        us_aqi: [70, 88, 94, null],
        pm2_5: [20, 29.4, 32.0, null],
      },
    });

    const { reading, forecast } = await ingestLocation(fixtures.fixtureLocations[0]!, mockFetch);
    assert.equal(AqiReadingSchema.safeParse(reading).success, true);
    assert.equal(ForecastResponseSchema.safeParse(forecast).success, true);
    assert.equal(reading.aqi, 88);
    // Jam yang lewat dan jam tanpa data tidak masuk prakiraan per jam.
    assert.deepEqual(forecast.hourly.map((h) => h.aqi), [88, 94]);

    const locRes = await fetch(`${baseUrl}/api/v1/aqi/locations/1`);
    assert.equal(locRes.status, 200);
    const locJson = await locRes.json();
    assert.equal(locJson.reading.aqi, 88);
    assert.equal(locJson.reading.stale, false);

    const forecastRes = await fetch(`${baseUrl}/api/v1/forecast/1`);
    assert.equal(forecastRes.status, 200);
    const forecastJson = await forecastRes.json();
    assert.equal(forecastJson.hourly[1].aqi, 94);

    const forbiddenAdmin = await fetch(`${baseUrl}/api/v1/admin/sources`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(forbiddenAdmin.status, 403);

    const okAdmin = await fetch(`${baseUrl}/api/v1/admin/sources`, {
      headers: { Authorization: "Bearer admin-token" },
    });
    assert.equal(okAdmin.status, 200);
    const adminJson = await okAdmin.json();
    assert.equal(AdminSourcesResponseSchema.safeParse(adminJson).success, true);
    assert.equal(adminJson.cachedLocations, 1);
  });
});

test("Ingestion refuses a missing AQI instead of saving it as 0", async () => {
  resetIngestionStoreForTest();
  const location = fixtures.fixtureLocations[1]!;
  const summary = await ingestLocations(
    [location],
    openMeteoFetch({ current: { time: omTime(Date.now()), us_aqi: null, pm2_5: 12 } }),
  );
  assert.equal(summary.failed, 1);
  assert.match(summary.errors[0]!, /us_aqi/);
  assert.equal(getIngestedReading(location.id), null);
});

test("Ingested readings turn stale after 3 hours and daily forecast follows WIB days", async () => {
  resetIngestionStoreForTest();
  const location = fixtures.fixtureLocations[2]!;
  // 16.00 UTC = 23.00 WIB, 17.00 UTC = 00.00 WIB hari berikutnya.
  const { forecast } = await ingestLocation(
    location,
    openMeteoFetch({
      current: { time: "2026-12-06T16:00", us_aqi: 50 },
      hourly: { time: ["2026-12-06T16:00", "2026-12-06T17:00"], us_aqi: [50, 120] },
    }),
  );
  assert.deepEqual(
    forecast.daily.map((d) => [d.date, d.aqiMax]),
    [["2026-12-06", 50], ["2026-12-07", 120]],
  );
  const observed = Date.parse("2026-12-06T16:00:00Z");
  assert.equal(getIngestedReading(location.id, observed + 60 * 60_000)!.stale, false);
  assert.equal(getIngestedReading(location.id, observed + 4 * 60 * 60_000)!.stale, true);
  assert.equal(getIngestedForecast(location.id, observed + 4 * 60 * 60_000), null);
});

test("Forecast rows from the table use only the latest issue and turn stale after 3 hours", () => {
  const row = (issued: string, target: string, aqi: number) => ({
    issued_at: issued,
    target_at: target,
    aqi_pred: aqi,
    pm25_pred: null,
  });
  // Format waktu seperti yang dikirim Postgres, urutan sengaja acak.
  const rows = [
    row("2026-12-06T16:00:00+00:00", "2026-12-06T17:00:00+00:00", 120),
    row("2026-12-06T15:00:00+00:00", "2026-12-06T16:00:00+00:00", 300),
    row("2026-12-06T16:00:00+00:00", "2026-12-06T16:00:00+00:00", 50),
  ];
  const issued = Date.parse("2026-12-06T16:00:00Z");
  const forecast = forecastFromRows(7, rows, issued + 60 * 60_000)!;
  assert.equal(ForecastResponseSchema.safeParse(forecast).success, true);
  assert.equal(forecast.issuedAt, "2026-12-06T16:00:00.000Z");
  assert.deepEqual(forecast.hourly.map((h) => [h.at, h.aqi]), [
    ["2026-12-06T16:00:00.000Z", 50],
    ["2026-12-06T17:00:00.000Z", 120],
  ]);
  assert.deepEqual(forecast.daily.map((d) => [d.date, d.aqiMax]), [["2026-12-06", 50], ["2026-12-07", 120]]);
  assert.equal(forecastFromRows(7, rows, issued + 4 * 60 * 60_000), null);
  assert.equal(forecastFromRows(7, []), null);
});

test("Internal ingest endpoint needs the cron secret", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/v1/internal/ingest`, { method: "POST" });
    assert.equal(res.status, 503); // CRON_SECRET belum diisi
  });
});

const PUSH_HEADERS = { Authorization: "Bearer valid-token", "Content-Type": "application/json" };

async function subscribe(baseUrl: string, endpoint: string, threshold = "sensitive", locationId = 1) {
  return fetch(`${baseUrl}/api/v1/me/push-subscriptions`, {
    method: "POST",
    headers: PUSH_HEADERS,
    body: JSON.stringify({ endpoint, keys: { p256dh: "p", auth: "a" }, locationId, threshold }),
  });
}

test("Push subscription rejects unknown locations and can be deleted", async () => {
  await withServer(async (baseUrl) => {
    assert.equal((await subscribe(baseUrl, "https://push.example/a", "sensitive", 9999)).status, 404);
    assert.equal((await subscribe(baseUrl, "https://push.example/a")).status, 201);

    const del = await fetch(`${baseUrl}/api/v1/me/push-subscriptions`, {
      method: "DELETE",
      headers: PUSH_HEADERS,
      body: JSON.stringify({ endpoint: "https://push.example/a" }),
    });
    assert.equal(del.status, 204);
    const result = await runAirAlerts(async () => {}, async () => {
      throw new Error("should not read air without subscriptions");
    });
    assert.equal(result.subscriptions, 0);
  });
});

test("Push public key and cron endpoint stay off until configured", async () => {
  await withServer(async (baseUrl) => {
    const key = await fetch(`${baseUrl}/api/v1/push/public-key`);
    assert.deepEqual(await key.json(), { publicKey: null });

    const run = await fetch(`${baseUrl}/api/v1/internal/air-alerts`, { method: "POST" });
    assert.equal(run.status, 503);
  });
});

test("Cron endpoint rejects a wrong secret", async () => {
  process.env.VAPID_PUBLIC_KEY = "pub";
  process.env.VAPID_PRIVATE_KEY = "priv";
  process.env.CRON_SECRET = "right-secret";
  try {
    await withServer(async (baseUrl) => {
      const run = await fetch(`${baseUrl}/api/v1/internal/air-alerts`, {
        method: "POST",
        headers: { "x-cron-secret": "wrong-secret" },
      });
      assert.equal(run.status, 401);
    });
  } finally {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.CRON_SECRET;
  }
});

test("runAirAlerts sends once per day and category, respects thresholds, and drops expired subscriptions", async () => {
  await withServer(async (baseUrl) => {
    await subscribe(baseUrl, "https://push.example/sensitive", "sensitive");
    await subscribe(baseUrl, "https://push.example/unhealthy", "unhealthy");
    await subscribe(baseUrl, "https://push.example/gone", "moderate");

    const now = Date.parse("2026-12-07T05:00:00Z");
    let aqi = 120; // sensitive
    const read = async (locationId: number) => ({
      location: { id: locationId, slug: "kota", name: "Kota Uji", province: "Uji", lat: 0, lon: 0 },
      reading: {
        locationId,
        observedAt: new Date(now - 30 * 60_000).toISOString(),
        aqi,
        category: "sensitive" as const,
        ispu: null,
        ispuCategory: null,
        dominantPollutant: "pm25" as const,
        pollutants: { pm25: null, pm10: null, o3: null, no2: null, so2: null, co: null },
        source: "open-meteo" as const,
        stale: false,
      },
    });
    const sent: { endpoint: string; payload: string }[] = [];
    const send = async (sub: StoredSubscription, payload: string) => {
      if (sub.endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      sent.push({ endpoint: sub.endpoint, payload });
    };

    const first = await runAirAlerts(send, read, now);
    assert.deepEqual(first, { subscriptions: 3, sent: 1, familySent: 0, removed: 1, failed: 0 });
    assert.equal(sent[0]!.endpoint, "https://push.example/sensitive");
    assert.match(JSON.parse(sent[0]!.payload).title, /Kota Uji/);

    const again = await runAirAlerts(send, read, now + 60 * 60_000);
    assert.equal(again.sent, 0);

    aqi = 170; // unhealthy: both remaining subscriptions get a new alert
    const worse = await runAirAlerts(send, read, now + 2 * 60 * 60_000);
    assert.deepEqual(worse, { subscriptions: 2, sent: 2, familySent: 0, removed: 0, failed: 0 });

    // Data lebih dari 3 jam tidak memicu peringatan.
    const old = await runAirAlerts(send, read, now + 24 * 60 * 60_000);
    assert.equal(old.sent, 0);
  });
});

test("runAirAlerts warns ahead when the ML projection crosses a user's threshold", async () => {
  await withServer(async (baseUrl) => {
    await subscribe(baseUrl, "https://push.example/sensitive", "sensitive");
    await subscribe(baseUrl, "https://push.example/hazardous", "hazardous");

    const now = Date.parse("2026-12-07T05:00:00Z");
    const read = async (locationId: number) => ({
      location: { id: locationId, slug: "kota", name: "Kota Uji", province: "Uji", lat: 0, lon: 0 },
      reading: {
        locationId,
        observedAt: new Date(now - 30 * 60_000).toISOString(),
        aqi: 80, // moderate
        category: "moderate" as const,
        ispu: null,
        ispuCategory: null,
        dominantPollutant: "pm25" as const,
        pollutants: { pm25: null, pm10: null, o3: null, no2: null, so2: null, co: null },
        source: "open-meteo" as const,
        stale: false,
      },
    });
    const sent: string[] = [];
    const send = async (_sub: StoredSubscription, payload: string) => {
      sent.push(payload);
    };
    let calls = 0;
    let projected: number | null = 160; // unhealthy
    const project = async () => {
      calls++;
      return projected;
    };
    const noFamily = async () => [];

    const first = await runAirAlerts(send, read, now, noFamily, project);
    assert.equal(first.sent, 1); // hanya yang batasnya "sensitive"
    assert.equal(calls, 1); // satu kali per kota
    assert.match(JSON.parse(sent[0]!).title, /diperkirakan memburuk/);
    assert.match(JSON.parse(sent[0]!).body, /AQI bisa sekitar 160/);

    assert.equal((await runAirAlerts(send, read, now + 60 * 60_000, noFamily, project)).sent, 0);

    projected = null; // service ML mati: tidak ada peringatan, tidak error
    assert.equal((await runAirAlerts(send, read, now + 2 * 60 * 60_000, noFamily, project)).sent, 0);
  });
});

test("runAirAlerts follows notification prefs and sends the morning summary and weekly report at 07.00 WIB", async () => {
  await withServer(async (baseUrl) => {
    await subscribe(baseUrl, "https://push.example/prefs", "sensitive");

    const monday7 = Date.parse("2026-12-07T00:17:00Z"); // Senin 07.17 WIB
    let now = monday7;
    const read = async (locationId: number) => ({
      location: { id: locationId, slug: "kota", name: "Kota Uji", province: "Uji", lat: 0, lon: 0 },
      reading: {
        locationId,
        observedAt: new Date(now - 30 * 60_000).toISOString(),
        aqi: 120, // sensitive, sudah melewati batas langganan
        category: "sensitive" as const,
        ispu: null,
        ispuCategory: null,
        dominantPollutant: "pm25" as const,
        pollutants: { pm25: null, pm10: null, o3: null, no2: null, so2: null, co: null },
        source: "open-meteo" as const,
        stale: false,
      },
    });
    const urls: string[] = [];
    const send = async (_sub: StoredSubscription, payload: string) => {
      urls.push(JSON.parse(payload).url);
    };
    const noFamily = async () => [];
    const noProjection = async () => null;
    let prefs = { realtime: false, daily: true, forecast: false, weekly: true };
    const prefsOf = async (ids: string[]) => new Map(ids.map((id) => [id, prefs]));
    const report = async () => ({ averageAqi: 90 }) as WeeklyReportResponse;

    // "Peringatan Udara" mati: tidak ada peringatan, hanya ringkasan pagi dan laporan mingguan.
    await runAirAlerts(send, read, now, noFamily, noProjection, prefsOf, report);
    assert.deepEqual(urls, ["/beranda", "/laporan"]);

    // Jam 08: tidak ada ringkasan. Setelah dinyalakan, peringatannya terkirim.
    urls.length = 0;
    now = monday7 + 60 * 60_000;
    prefs = { ...prefs, realtime: true };
    await runAirAlerts(send, read, now, noFamily, noProjection, prefsOf, report);
    assert.deepEqual(urls, ["/peringatan"]);
  });
});

const ADMIN_HEADERS = { Authorization: "Bearer admin-token", "Content-Type": "application/json" };
const USER_HEADERS = { Authorization: "Bearer valid-token", "Content-Type": "application/json" };

test("Haze reports: one report per idempotency key, public only after admin review, without exact point", async () => {
  await withServer(async (baseUrl) => {
    const body = {
      lat: -2.21,
      lon: 113.92,
      haze: "thick",
      visibility: "reduced",
      burningSmell: true,
      note: "Di depan rumah",
      idempotencyKey: "k-1",
    };
    const anon = await fetch(`${baseUrl}/api/v1/reports`, { method: "POST", body: JSON.stringify(body) });
    assert.equal(anon.status, 401);

    const first = await fetch(`${baseUrl}/api/v1/reports`, { method: "POST", headers: USER_HEADERS, body: JSON.stringify(body) });
    assert.equal(first.status, 201);
    const created = CitizenReportSchema.parse(await first.json());
    assert.equal(created.status, "pending");
    const again = await fetch(`${baseUrl}/api/v1/reports`, { method: "POST", headers: USER_HEADERS, body: JSON.stringify(body) });
    assert.equal((await again.json()).id, created.id);

    const nearby = async () =>
      NearbyReportsResponseSchema.parse(await (await fetch(`${baseUrl}/api/v1/reports?lat=-2.2&lon=113.9`)).json()).reports;
    assert.equal((await nearby()).length, 0);

    const notAdmin = await fetch(`${baseUrl}/api/v1/admin/reports`, { headers: USER_HEADERS });
    assert.equal(notAdmin.status, 403);
    const pending = AdminReportsResponseSchema.parse(
      await (await fetch(`${baseUrl}/api/v1/admin/reports`, { headers: ADMIN_HEADERS })).json(),
    );
    assert.deepEqual(pending.reports.map((r) => r.id), [created.id]);

    const review = await fetch(`${baseUrl}/api/v1/admin/reports/${created.id}`, {
      method: "PATCH",
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ status: "verified" }),
    });
    assert.equal(review.status, 200);
    const missing = await fetch(`${baseUrl}/api/v1/admin/reports/999`, {
      method: "PATCH",
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ status: "verified" }),
    });
    assert.equal(missing.status, 404);

    const [shown] = await nearby();
    assert.equal(shown!.id, created.id);
    assert.equal("lat" in shown!, false);
    assert.equal("note" in shown!, false);
    // Jauh dari laporan (Jakarta), tidak ikut tampil.
    const far = await (await fetch(`${baseUrl}/api/v1/reports?lat=-6.2&lon=106.8`)).json();
    assert.equal(far.reports.length, 0);
  });
});

test("Clean air places: admin manages them, public list shows only nearby places, nearest first", async () => {
  await withServer(async (baseUrl) => {
    const place = (name: string, lat: number, lon: number) => ({
      name,
      type: "library",
      hours: null,
      lat,
      lon,
      activeDuringHaze: true,
    });
    const add = (body: object) =>
      fetch(`${baseUrl}/api/v1/admin/shelters`, { method: "POST", headers: ADMIN_HEADERS, body: JSON.stringify(body) });

    assert.equal((await fetch(`${baseUrl}/api/v1/admin/shelters`, { method: "POST", headers: USER_HEADERS, body: "{}" })).status, 403);
    assert.equal((await add({ name: "" })).status, 400);
    const far = ShelterSchema.parse(await (await add(place("Jauh", -2.3, 113.95))).json());
    const near = ShelterSchema.parse(await (await add(place("Dekat", -2.21, 113.92))).json());
    await add(place("Jakarta", -6.2, 106.8));

    const list = SheltersResponseSchema.parse(await (await fetch(`${baseUrl}/api/v1/shelters?lat=-2.2&lon=113.9`)).json());
    assert.deepEqual(list.shelters.map((s) => s.name), ["Dekat", "Jauh"]);

    const updated = await fetch(`${baseUrl}/api/v1/admin/shelters/${near.id}`, {
      method: "PATCH",
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ activeDuringHaze: false }),
    });
    assert.equal((await updated.json()).activeDuringHaze, false);

    assert.equal((await fetch(`${baseUrl}/api/v1/admin/shelters/${far.id}`, { method: "DELETE", headers: ADMIN_HEADERS })).status, 204);
    assert.equal((await fetch(`${baseUrl}/api/v1/admin/shelters/${far.id}`, { method: "DELETE", headers: ADMIN_HEADERS })).status, 404);
    const all = AdminSheltersResponseSchema.parse(
      await (await fetch(`${baseUrl}/api/v1/admin/shelters`, { headers: ADMIN_HEADERS })).json(),
    );
    assert.deepEqual(all.shelters.map((s) => s.name).sort(), ["Dekat", "Jakarta"]);
  });
});

test("A new profile starts before onboarding and keeps its answers", async () => {
  await withServer(async (baseUrl) => {
    const get = async () => ProfileSchema.parse(await (await fetch(`${baseUrl}/api/v1/me/profile`, { headers: USER_HEADERS })).json());
    const fresh = await get();
    assert.equal(fresh.onboarded, false);
    assert.deepEqual(fresh.conditions, ["none"]);

    await fetch(`${baseUrl}/api/v1/me/profile`, {
      method: "PATCH",
      headers: USER_HEADERS,
      body: JSON.stringify({ conditions: ["asthma", "elderly"], threshold: "moderate", onboarded: true }),
    });
    const saved = await get();
    assert.equal(saved.onboarded, true);
    assert.deepEqual(saved.conditions, ["asthma", "elderly"]);
    assert.equal(saved.threshold, "moderate");
  });
});

test("Favorites show the city's latest reading and reject unknown cities", async () => {
  await withServer(async (baseUrl) => {
    const location = fixtures.fixtureLocations[1]!;
    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    await ingestLocation(location, openMeteoFetch({ current: { time: omTime(hour), us_aqi: 177 } }));

    const add = (locationId: number) =>
      fetch(`${baseUrl}/api/v1/me/favorites`, { method: "POST", headers: USER_HEADERS, body: JSON.stringify({ locationId }) });
    assert.equal((await add(999)).status, 404);
    assert.equal((await add(location.id)).status, 201);

    const list = FavoritesResponseSchema.parse(
      await (await fetch(`${baseUrl}/api/v1/me/favorites`, { headers: USER_HEADERS })).json(),
    );
    assert.equal(list.favorites[0]!.location.id, location.id);
    assert.equal(list.favorites[0]!.current?.aqi, 177);
  });
});

test("Profile rows from the users table fill missing prefs and conditions", () => {
  const profile = profileFromRow(
    {
      user_id: 1,
      nama: "",
      email: "",
      conditions: [],
      alert_threshold: "unhealthy",
      prefs: { weekly: true },
      onboarded: true,
      created_at: "2026-12-07T08:00:00+00:00",
    },
    undefined,
  );
  assert.equal(ProfileSchema.safeParse(profile).success, true);
  assert.deepEqual(profile.conditions, ["none"]);
  assert.deepEqual(profile.prefs, { realtime: true, daily: true, forecast: true, weekly: true });
  assert.equal(profile.createdAt, "2026-12-07T08:00:00.000Z");
});

test("Family mode: CRUD per account, limit of five, and validation", async () => {
  await withServer(async (baseUrl) => {
    const url = `${baseUrl}/api/v1/me/family`;
    const ibu = { name: "Ibu", locationId: 2, conditions: ["elderly", "asthma"], threshold: "sensitive" };

    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { method: "POST", headers: USER_HEADERS, body: JSON.stringify({ ...ibu, locationId: 9999 }) })).status, 404);
    assert.equal(
      (await fetch(url, { method: "POST", headers: USER_HEADERS, body: JSON.stringify({ ...ibu, conditions: ["none", "asthma"] }) })).status,
      400,
    );

    const created = await fetch(url, { method: "POST", headers: USER_HEADERS, body: JSON.stringify(ibu) });
    assert.equal(created.status, 201);
    const member = await created.json();
    assert.equal(member.name, "Ibu");
    assert.equal(member.location.id, 2);
    assert.deepEqual(member.conditions, ["elderly", "asthma"]);

    // Akun lain tidak melihat dan tidak bisa mengubah anggota ini.
    const other = await fetch(url, { headers: ADMIN_HEADERS });
    assert.deepEqual((await other.json()).members, []);
    const steal = await fetch(`${url}/${member.id}`, { method: "PATCH", headers: ADMIN_HEADERS, body: JSON.stringify({ name: "X" }) });
    assert.equal(steal.status, 404);
    assert.equal((await fetch(`${url}/${member.id}`, { method: "DELETE", headers: ADMIN_HEADERS })).status, 404);

    const patched = await fetch(`${url}/${member.id}`, {
      method: "PATCH",
      headers: USER_HEADERS,
      body: JSON.stringify({ threshold: "unhealthy", locationId: 3 }),
    });
    assert.equal(patched.status, 200);
    const updated = await patched.json();
    assert.equal(updated.threshold, "unhealthy");
    assert.equal(updated.location.id, 3);
    assert.equal(updated.name, "Ibu");
    assert.equal((await fetch(`${url}/${member.id}`, { method: "PATCH", headers: USER_HEADERS, body: "{}" })).status, 400);

    for (let i = 0; i < 4; i++) {
      const res = await fetch(url, { method: "POST", headers: USER_HEADERS, body: JSON.stringify({ ...ibu, name: `Anggota ${i}` }) });
      assert.equal(res.status, 201);
    }
    const sixth = await fetch(url, { method: "POST", headers: USER_HEADERS, body: JSON.stringify(ibu) });
    assert.equal(sixth.status, 400);

    assert.equal((await fetch(`${url}/${member.id}`, { method: "DELETE", headers: USER_HEADERS })).status, 204);
    assert.equal((await fetch(`${url}/${member.id}`, { method: "DELETE", headers: USER_HEADERS })).status, 404);
    assert.equal((await (await fetch(url, { headers: USER_HEADERS })).json()).members.length, 4);
  });
});

test("runAirAlerts warns the caregiver once per day when a family member's city reaches their threshold", async () => {
  await withServer(async (baseUrl) => {
    // Pengasuh tinggal di kota 1 dengan udara baik, ibunya di kota 2.
    await subscribe(baseUrl, "https://push.example/caregiver", "unhealthy", 1);
    const add = (body: object) =>
      fetch(`${baseUrl}/api/v1/me/family`, { method: "POST", headers: USER_HEADERS, body: JSON.stringify(body) });
    await add({ name: "Ibu", locationId: 2, conditions: ["elderly"], threshold: "sensitive" });
    await add({ name: "Adik", locationId: 2, conditions: ["none"], threshold: "unhealthy" });
    // Anggota milik akun tanpa langganan push tidak memicu apa pun.
    await fetch(`${baseUrl}/api/v1/me/family`, {
      method: "POST",
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ name: "Kakek", locationId: 2, conditions: ["elderly"], threshold: "moderate" }),
    });

    const now = Date.parse("2026-12-07T05:00:00Z");
    const aqiByCity: Record<number, number> = { 1: 40, 2: 130 };
    const read = async (locationId: number) => ({
      location: { id: locationId, slug: `kota-${locationId}`, name: `Kota ${locationId}`, province: "Uji", lat: 0, lon: 0 },
      reading: {
        locationId,
        observedAt: new Date(now - 30 * 60_000).toISOString(),
        aqi: aqiByCity[locationId]!,
        category: "sensitive" as const,
        ispu: null,
        ispuCategory: null,
        dominantPollutant: "pm25" as const,
        pollutants: { pm25: null, pm10: null, o3: null, no2: null, so2: null, co: null },
        source: "open-meteo" as const,
        stale: false,
      },
    });
    const sent: string[] = [];
    const send = async (_sub: StoredSubscription, payload: string) => {
      sent.push(payload);
    };

    const first = await runAirAlerts(send, read, now);
    assert.deepEqual(first, { subscriptions: 1, sent: 1, familySent: 1, removed: 0, failed: 0 });
    const payload = JSON.parse(sent[0]!);
    assert.match(payload.title, /Ibu/);
    assert.match(payload.body, /Kota 2, AQI 130/);
    assert.equal(payload.url, "/keluarga");

    assert.equal((await runAirAlerts(send, read, now + 60 * 60_000)).familySent, 0);

    aqiByCity[2] = 180; // Tidak sehat: Ibu dapat peringatan baru, Adik pertama kali.
    assert.equal((await runAirAlerts(send, read, now + 2 * 60 * 60_000)).familySent, 2);
  });
});

test("Weekly report uses the city's stored readings and this week's check-ins", async () => {
  await withServer(async (baseUrl) => {
    const url = (q: string) => `${baseUrl}/api/v1/me/report${q}`;
    const auth = { headers: USER_HEADERS };
    assert.equal((await fetch(url("?locationId=1"))).status, 401);
    assert.equal((await fetch(url(""), auth)).status, 400);
    assert.equal((await fetch(url("?locationId=9999"), auth)).status, 404);

    const empty = WeeklyReportResponseSchema.parse(await (await fetch(url("?locationId=1"), auth)).json());
    assert.equal(empty.averageAqi, null);
    assert.equal(empty.worstDay, null);
    assert.equal(empty.checkinCount, 0);

    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const city = fixtures.fixtureLocations.find((l) => l.id === 1)!;
    await ingestLocation(city, openMeteoFetch({ current: { time: omTime(hour - 3_600_000), us_aqi: 50, pm2_5: 12 } }));
    await ingestLocation(city, openMeteoFetch({ current: { time: omTime(hour), us_aqi: 110, pm2_5: 40 } }));
    await fetch(`${baseUrl}/api/v1/me/checkins`, {
      method: "POST",
      headers: USER_HEADERS,
      body: JSON.stringify({ locationId: 2, symptoms: ["sesak"], inhalerUsed: false }),
    });

    const report = WeeklyReportResponseSchema.parse(await (await fetch(url("?locationId=1"), auth)).json());
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(hour);
    assert.equal(report.to, today);
    assert.equal(report.averageAqi, 80);
    assert.deepEqual(report.worstDay, { date: today, aqi: 110, category: "sensitive" });
    assert.equal(report.checkinCount, 1);
  });
});

test("UU PDP: export returns the account's data, delete removes it and leaves other accounts alone", async () => {
  await withServer(async (baseUrl) => {
    const post = (path: string, headers: Record<string, string>, body: unknown) =>
      fetch(`${baseUrl}/api/v1${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    const member = { name: "Ibu", locationId: 2, conditions: ["elderly"], threshold: "sensitive" };

    assert.equal((await fetch(`${baseUrl}/api/v1/me/export`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/v1/me`, { method: "DELETE" })).status, 401);

    await post("/me/favorites", USER_HEADERS, { locationId: 1 });
    await post("/me/family", USER_HEADERS, member);
    await post("/me/family", ADMIN_HEADERS, member);
    await post("/me/checkins", USER_HEADERS, { locationId: 1, symptoms: ["sesak"], inhalerUsed: false });
    await post("/reports", USER_HEADERS, {
      lat: -2.21,
      lon: 113.92,
      haze: "thick",
      visibility: "reduced",
      burningSmell: true,
      note: null,
      idempotencyKey: "pdp-1",
    });
    await subscribe(baseUrl, "https://push.example/pdp");

    const exported = await fetch(`${baseUrl}/api/v1/me/export`, { headers: USER_HEADERS });
    assert.equal(exported.status, 200);
    const data = UserExportResponseSchema.parse(await exported.json());
    assert.equal(data.profile.email, "aufa@example.com");
    assert.deepEqual(data.favorites.map((f) => f.location.id), [1]);
    assert.equal(data.family.length, 1);
    assert.equal(data.checkins.length, 1);
    assert.equal(data.reports.length, 1);

    const deleted = await fetch(`${baseUrl}/api/v1/me`, { method: "DELETE", headers: USER_HEADERS });
    assert.equal(deleted.status, 200);
    assert.equal(DeleteAccountResponseSchema.safeParse(await deleted.json()).success, true);

    const after = UserExportResponseSchema.parse(
      await (await fetch(`${baseUrl}/api/v1/me/export`, { headers: USER_HEADERS })).json(),
    );
    assert.equal(after.profile.onboarded, false);
    assert.deepEqual([after.favorites, after.family, after.checkins, after.reports], [[], [], [], []]);
    // Langganan Web Push ikut terhapus, jadi tidak ada lagi yang dibaca atau dikirimi.
    const alerts = await runAirAlerts(
      async () => assert.fail("tidak boleh mengirim"),
      async () => assert.fail("tidak boleh membaca"),
      Date.now(),
    );
    assert.equal(alerts.subscriptions, 0);

    const adminFamily = await (await fetch(`${baseUrl}/api/v1/me/family`, { headers: ADMIN_HEADERS })).json();
    assert.equal(adminFamily.members.length, 1);
  });
});

test("GET /api/v1/health reports db and cache checks", async () => {
  await withServer(async (baseUrl) => {
    const json = HealthResponseSchema.parse(await (await fetch(`${baseUrl}/api/v1/health`)).json());
    assert.deepEqual(json.checks, { db: true, cache: true });
    assert.equal(json.status, "ok");
  });
});

test("FIRMS: CSV becomes hotspots, bad rows and error pages are handled, endpoint needs the key", async () => {
  const csv = [
    "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight",
    "-2.21,113.92,330.5,0.4,0.4,2026-12-07,545,N,VIIRS,h,2.0NRT,290.1,12.3,D",
    "-0.5,101.4,301.2,0.4,0.4,2026-12-07,1830,N,VIIRS,l,2.0NRT,288.0,,N",
    "bukan,angka,,,,2026-12-07,0100,N,VIIRS,n,2.0NRT,,1,N",
  ].join("\r\n");
  const spots = parseFirmsCsv(csv, "VIIRS_SNPP_NRT");
  assert.equal(spots.length, 2);
  assert.deepEqual(spots[0], {
    detectedAt: "2026-12-07T05:45:00.000Z",
    lat: -2.21,
    lon: 113.92,
    frp: 12.3,
    confidence: "high",
    satellite: "VIIRS_SNPP_NRT",
  });
  assert.equal(spots[1]!.frp, null);
  assert.equal(spots[1]!.confidence, "low");
  assert.throws(() => parseFirmsCsv("Invalid MAP_KEY.", "VIIRS_SNPP_NRT"), /tidak mengirim CSV/);

  assert.match(buildFirmsUrl("kunci", "VIIRS_SNPP_NRT"), /\/api\/area\/csv\/kunci\/VIIRS_SNPP_NRT\/94,-11,142,6\/1$/);
  const urls: string[] = [];
  const fakeFetch = (async (url: string) => {
    urls.push(url);
    return url.includes("NOAA20") ? new Response("down", { status: 500 }) : new Response(csv);
  }) as unknown as typeof fetch;
  const summary = await ingestFirms("kunci", fakeFetch);
  assert.equal(urls.length, 2);
  assert.equal(summary.fetched, 2);
  assert.equal(summary.stored, 0); // tanpa Supabase tidak ada yang disimpan
  assert.deepEqual(summary.errors, ["FIRMS HTTP 500 untuk VIIRS_NOAA20_NRT"]);

  process.env.CRON_SECRET = "right-secret";
  try {
    await withServer(async (baseUrl) => {
      const run = (secret: string) =>
        fetch(`${baseUrl}/api/v1/internal/firms`, { method: "POST", headers: { "x-cron-secret": secret } });
      assert.equal((await run("wrong-secret")).status, 401);
      assert.equal((await run("right-secret")).status, 503); // FIRMS_MAP_KEY belum diisi
    });
  } finally {
    delete process.env.CRON_SECRET;
  }
});
