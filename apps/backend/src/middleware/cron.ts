import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { sendError } from "./validate";

/** Untuk endpoint /internal/* yang dipanggil terjadwal (.github/workflows/air-alerts.yml), bukan oleh pengguna. */
export function requireCronSecret(req: Request, res: Response, next: NextFunction) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return sendError(res, 503, "UPSTREAM_UNAVAILABLE", "CRON_SECRET belum dikonfigurasi");
  }
  const given = Buffer.from(req.get("x-cron-secret") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return sendError(res, 401, "UNAUTHORIZED", "Rahasia cron tidak cocok");
  }
  return next();
}
