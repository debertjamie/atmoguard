import rateLimit from "express-rate-limit";

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 120;

export function createRateLimiter(
  windowMs = DEFAULT_WINDOW_MS,
  maxRequests = DEFAULT_MAX_REQUESTS,
) {
  return rateLimit({
    windowMs,
    limit: maxRequests,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Terlalu banyak permintaan, coba lagi beberapa saat.",
      },
    },
  });
}

export const apiRateLimiter = createRateLimiter();
export const authRateLimiter = createRateLimiter(60_000, 60);

/** Semua tes memakai alamat lokal yang sama, jadi hitungannya direset per server tes. */
export function resetRateLimitsForTest(): void {
  for (const ip of ["::1", "127.0.0.1", "::ffff:127.0.0.1"]) {
    void apiRateLimiter.resetKey(ip);
    void authRateLimiter.resetKey(ip);
  }
}
