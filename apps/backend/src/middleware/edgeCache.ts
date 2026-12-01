import type { NextFunction, Request, Response } from "express";

/**
 * Sets CDN/edge caching headers (FR11) on public read-only endpoints.
 * Express handles ETag generation automatically for JSON responses.
 */
export function edgeCache(sMaxAgeSeconds = 300, staleWhileRevalidateSeconds = 600) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      "Cache-Control",
      `public, max-age=60, s-maxage=${sMaxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`,
    );
    next();
  };
}
