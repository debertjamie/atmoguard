import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import {
  ApiErrorSchema,
  CheckinRecordSchema,
  CurrentAqiResponseSchema,
  DeleteAccountResponseSchema,
  FavoriteSchema,
  FavoritesResponseSchema,
  ForecastResponseSchema,
  HazeResponseSchema,
  HealthResponseSchema,
  LocationSearchResponseSchema,
  PersonalThresholdResponseSchema,
  PlanResponseSchema,
  ProfileSchema,
  RecommendationResponseSchema,
  SchoolStatusResponseSchema,
  UserExportResponseSchema,
} from "@atmoguard/shared";
import { createApp } from "./app";
import { resetCheckinStoreForTest } from "./services/checkinService";
import { resetMeStoreForTest } from "./services/meService";
import {
  isOptedOutWhatsApp,
  registerSchoolContact,
  resetNotificationStoreForTest,
} from "./services/notificationService";
import { decryptPii, encryptPii } from "./utils/crypto";

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  resetMeStoreForTest();
  resetCheckinStoreForTest();
  resetNotificationStoreForTest();
  const app = createApp({
    verifyToken: async (token) => {
      if (token === "valid-token") {
        return { id: "user-123", email: "aufa@example.com", role: "user" };
      }
      if (token === "school-admin-token") {
        return { id: "admin-1", email: "kepsek@example.com", role: "school_admin" };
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

test("GET /api/v1/health returns valid HealthResponse with readiness checks", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(HealthResponseSchema.safeParse(json).success, true);
    assert.deepEqual(json.checks, { db: true, cache: true });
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

    const schoolRes = await fetch(`${baseUrl}/api/v1/schools/1/status`);
    assert.equal(schoolRes.status, 200);
    assert.equal(
      SchoolStatusResponseSchema.safeParse(await schoolRes.json()).success,
      true,
    );
  });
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

    const firstRes = await fetch(`${baseUrl}/api/v1/me/checkins`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    assert.equal(firstRes.status, 201);
    const firstJson = await firstRes.json();
    assert.equal(CheckinRecordSchema.safeParse(firstJson).success, true);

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
      }),
    });
    assert.equal(pushRes.status, 201);

    const reportRes = await fetch(`${baseUrl}/api/v1/me/report?week=2026-W48`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(reportRes.status, 200);
    const reportJson = await reportRes.json();
    assert.equal(reportJson.week, "2026-W48");
    assert.match(reportJson.disclaimer, /bukan alat diagnosis/i);

    const webhookRes = await fetch(`${baseUrl}/api/v1/webhooks/clerk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "user.created", data: { id: "user_1" } }),
    });
    assert.equal(webhookRes.status, 401);

    const forbiddenBroadcast = await fetch(
      `${baseUrl}/api/v1/schools/1/broadcast`,
      {
        method: "POST",
        headers: { Authorization: "Bearer valid-token" },
      },
    );
    assert.equal(forbiddenBroadcast.status, 403);

    const allowedBroadcast = await fetch(
      `${baseUrl}/api/v1/schools/1/broadcast`,
      {
        method: "POST",
        headers: { Authorization: "Bearer school-admin-token" },
      },
    );
    assert.equal(allowedBroadcast.status, 202);
  });
});

test("encryptPii and decryptPii round-trip WhatsApp numbers securely", () => {
  process.env.WA_ENCRYPTION_KEY = "a".repeat(64);
  const phone = "+6281234567890";
  const encrypted = encryptPii(phone);
  assert.notEqual(encrypted, phone);
  assert.equal(decryptPii(encrypted), phone);
});

test("UU PDP /me/export, DELETE /me, and WhatsApp opt-out webhook work as expected", async () => {
  await withServer(async (baseUrl) => {
    const authHeaders = {
      Authorization: "Bearer valid-token",
      "Content-Type": "application/json",
    };

    await fetch(`${baseUrl}/api/v1/me/favorites`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ locationId: 1 }),
    });

    const exportRes = await fetch(`${baseUrl}/api/v1/me/export`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(exportRes.status, 200);
    const exportJson = await exportRes.json();
    assert.equal(UserExportResponseSchema.safeParse(exportJson).success, true);
    assert.equal(exportJson.favorites.length, 1);

    const deleteRes = await fetch(`${baseUrl}/api/v1/me`, {
      method: "DELETE",
      headers: { Authorization: "Bearer valid-token" },
    });
    assert.equal(deleteRes.status, 200);
    assert.equal(
      DeleteAccountResponseSchema.safeParse(await deleteRes.json()).success,
      true,
    );

    const afterExport = await fetch(`${baseUrl}/api/v1/me/export`, {
      headers: { Authorization: "Bearer valid-token" },
    });
    const afterJson = await afterExport.json();
    assert.equal(afterJson.favorites.length, 0);

    const prevSecret = process.env.ACS_WEBHOOK_SECRET;
    process.env.ACS_WEBHOOK_SECRET = "test-acs-secret";
    try {
      registerSchoolContact(1, "+6281234567890");
      registerSchoolContact(1, "+6281111111111");

      const waRes = await fetch(`${baseUrl}/api/v1/webhooks/whatsapp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-acs-webhook-secret": "test-acs-secret",
        },
        body: JSON.stringify({ action: "opt_out", from: "081234567890" }),
      });
      assert.equal(waRes.status, 200);
      assert.equal(isOptedOutWhatsApp("+6281234567890"), true);

      const broadcastRes = await fetch(
        `${baseUrl}/api/v1/schools/1/broadcast`,
        {
          method: "POST",
          headers: { Authorization: "Bearer school-admin-token" },
        },
      );
      assert.equal(broadcastRes.status, 202);
      const broadcastJson = await broadcastRes.json();
      assert.equal(broadcastJson.recipientCount, 1);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.ACS_WEBHOOK_SECRET;
      } else {
        process.env.ACS_WEBHOOK_SECRET = prevSecret;
      }
    }
  });
});
