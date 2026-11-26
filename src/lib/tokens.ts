import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { env } from "./env";

export interface AccessPayload { sub: string; role: Role }

/** Short-lived token sent with every request (Authorization: Bearer ...). */
export function signAccessToken(userId: string, role: Role): string {
  return jwt.sign({ role }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  const p = jwt.verify(token, env.JWT_ACCESS_SECRET) as jwt.JwtPayload & { role: Role };
  return { sub: String(p.sub), role: p.role };
}

/** Long-lived refresh token: random, opaque, and stored only as a SHA-256 hash. */
export function newRefreshToken() {
  const token = crypto.randomBytes(48).toString("base64url");
  return { token, hash: hashToken(token), expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400_000) };
}

export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
