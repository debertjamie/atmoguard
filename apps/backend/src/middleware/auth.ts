import { verifyToken as verifyClerkToken } from "@clerk/backend";
import type { NextFunction, Request, Response } from "express";
import { sendError } from "./validate";

export interface AuthUser {
  /** Clerk user ID (`sub` claim) */
  id: string;
  email?: string;
  role?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export type TokenVerifier = (token: string) => Promise<AuthUser | null>;

const defaultVerifyToken: TokenVerifier = async (token: string) => {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const jwtKey = process.env.CLERK_JWT_KEY;
  const authorizedParties = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!secretKey && !jwtKey) {
    return null;
  }

  try {
    const payload = await verifyClerkToken(token, {
      ...(secretKey ? { secretKey } : {}),
      ...(jwtKey ? { jwtKey } : {}),
      ...(authorizedParties.length > 0 ? { authorizedParties } : {}),
    });

    if (!payload.sub) return null;
    const role =
      typeof (payload as Record<string, unknown>).role === "string"
        ? ((payload as Record<string, unknown>).role as string)
        : undefined;

    return {
      id: payload.sub,
      ...(typeof payload.email === "string" ? { email: payload.email } : {}),
      ...(role ? { role } : {}),
    };
  } catch {
    return null;
  }
};

export function createAuthMiddleware(
  verifyToken: TokenVerifier = defaultVerifyToken,
) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(
        res,
        401,
        "UNAUTHORIZED",
        "Missing or invalid Authorization header",
      );
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      return sendError(res, 401, "UNAUTHORIZED", "Missing bearer token");
    }

    const user = await verifyToken(token);
    if (!user) {
      return sendError(res, 401, "UNAUTHORIZED", "Unauthorized token");
    }

    req.user = user;
    return next();
  };
}

export function requireRole(...allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const role = req.user?.role;
    if (!role || !allowedRoles.includes(role)) {
      return sendError(
        res,
        403,
        "FORBIDDEN",
        "Anda tidak memiliki akses untuk tindakan ini",
      );
    }
    return next();
  };
}

export const authenticateUser = createAuthMiddleware();
