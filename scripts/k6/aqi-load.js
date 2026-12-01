import http from "k6/http";
import { check, sleep } from "k6";

// Usage:
//   k6 run -e BASE_URL=http://127.0.0.1:5000 scripts/k6/aqi-load.js
//   k6 run -e BASE_URL=https://atmoguard-stg.azurefd.net scripts/k6/aqi-load.js

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:5000";

export const options = {
  stages: [
    { duration: "15s", target: 20 },
    { duration: "30s", target: 50 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(95)<500"],
  },
};

export default function () {
  const currentRes = http.get(
    `${BASE_URL}/api/v1/aqi/current?lat=-7.7956&lon=110.3695`,
  );
  check(currentRes, {
    "current AQI status 200": (r) => r.status === 200,
  });

  const cachedRes = http.get(`${BASE_URL}/api/v1/aqi/locations/1`);
  check(cachedRes, {
    "location AQI status 200": (r) => r.status === 200,
    "edge cache header present": (r) =>
      String(r.headers["Cache-Control"] || "").includes("s-maxage=300"),
  });

  sleep(1);
}
