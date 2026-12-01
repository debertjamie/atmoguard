import type { NextFunction, Request, Response } from "express";
import { getSupabaseClient, isSupabaseConfigured } from "../config/supabase";
import { sendError } from "./validate";

export interface AuthUser {
  id: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export type TokenVerifier = (token: string) => Promise<AuthUser | null>;

const defaultVerifyToken: TokenVerifier = async (token: string) => {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const {
    data: { user },
    error,
  } = await getSupabaseClient().auth.getUser(token);
  if (error || !user) return null;
  return { id: user.id, email: user.email };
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
