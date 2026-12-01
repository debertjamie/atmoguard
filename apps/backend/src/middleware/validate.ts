import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import type { ErrorResponse } from "@atmoguard/shared";

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response<ErrorResponse> {
  return res.status(status).json({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  });
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        "BAD_REQUEST",
        "Query parameter tidak valid",
        parsed.error.issues,
      );
    }
    res.locals.query = parsed.data;
    return next();
  };
}

export function validateParams<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        "BAD_REQUEST",
        "Path parameter tidak valid",
        parsed.error.issues,
      );
    }
    res.locals.params = parsed.data;
    return next();
  };
}

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        "BAD_REQUEST",
        "Request body tidak valid",
        parsed.error.issues,
      );
    }
    res.locals.body = parsed.data;
    return next();
  };
}
