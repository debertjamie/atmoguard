import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import type { TokenVerifier } from "./middleware/auth";
import { createRateLimiter } from "./middleware/rateLimit";
import { sendError } from "./middleware/validate";
import { createV1Router } from "./routes/v1";

export interface AppOptions {
  verifyToken?: TokenVerifier;
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.set("trust proxy", 1);
  const allowedOrigins = (
    process.env.CORS_ORIGIN || "http://localhost:3000"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: "256kb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(createRateLimiter());

  // Legacy health endpoint kept for backwards compatibility
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.use("/api/v1", createV1Router(options.verifyToken));

  app.use((_req, res) => {
    sendError(res, 404, "NOT_FOUND", "Endpoint tidak ditemukan");
  });

  // Error dari route async (misalnya Supabase gagal) dijawab JSON, bukan halaman HTML dengan stack trace.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    sendError(res, 500, "INTERNAL", "Terjadi kesalahan di server");
  });

  return app;
}
