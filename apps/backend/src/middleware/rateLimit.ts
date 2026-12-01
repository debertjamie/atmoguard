import type { NextFunction, Request, Response } from "express";
import { sendError } from "./validate";

interface Bucket {
  count: number;
  resetAt: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 120;

/**
 * Simple in-memory rate limiter per IP.
 * Can be backed by Redis in production when REDIS_URL is configured.
 */
export function createRateLimiter(
  windowMs = DEFAULT_WINDOW_MS,
  maxRequests = DEFAULT_MAX_REQUESTS,
) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSec));
      return sendError(
        res,
        429,
        "RATE_LIMITED",
        "Terlalu banyak permintaan, coba lagi beberapa saat.",
      );
    }

    existing.count += 1;
    return next();
  };
}
