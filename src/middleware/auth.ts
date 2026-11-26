import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { verifyAccessToken } from "../lib/tokens";
import { forbidden, unauthorized } from "../lib/errors";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: { id: string; role: Role } }
  }
}

/** Checks the Bearer token, and that the account still exists and is not blocked. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) throw unauthorized();
    let payload;
    try { payload = verifyAccessToken(token); } catch { throw unauthorized("Your session has expired — log in again"); }
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true, blocked: true } });
    if (!user) throw unauthorized();
    if (user.blocked) throw forbidden("This account is blocked");
    req.user = { id: user.id, role: user.role };
    next();
  } catch (e) { next(e); }
}

/** Same as requireAuth when a token is sent; lets the request through as a guest when none is sent. */
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization) return next();
  return requireAuth(req, res, next);
}

/** Only the listed roles may continue. Use after requireAuth. */
export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden(`Only ${roles.join(" or ").toLowerCase()} accounts can do this`));
  next();
};
