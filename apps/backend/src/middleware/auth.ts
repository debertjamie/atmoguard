import { verifyToken as verifyClerkToken } from "@clerk/backend";
import type { NextFunction, Request, Response } from "express";
import { sendError } from "./validate";

export interface AuthUser {
  /** Clerk user ID (`sub` claim) */
  id: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export type TokenVerifier = (token: string) => Promise<AuthUser | null>;

const defaultVerifyToken: TokenVerifier = async (token: string) => {
  const secretKey = process.env.CLERK_SECRET_KEY;
  const jwtKey = process.env.CLERK_JWT_KEY;

  if (!secretKey && !jwtKey) {
    return null;
  }

  try {
    const payload = await verifyClerkToken(token, {
      ...(secretKey ? { secretKey } : {}),
      ...(jwtKey ? { jwtKey } : {}),
    });

    if (!payload.sub) return null;
    return {
      id: payload.sub,
      ...(typeof payload.email === "string" ? { email: payload.email } : {}),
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

export const authenticateUser = createAuthMiddleware();
