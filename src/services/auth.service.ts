import bcrypt from "bcryptjs";
import type { z } from "zod";
import { prisma } from "../lib/prisma";
import { conflict, forbidden, unauthorized } from "../lib/errors";
import { hashToken, newRefreshToken, signAccessToken } from "../lib/tokens";
import type { registerBody } from "../validators/schemas";

const BCRYPT_ROUNDS = 10;
const publicUser = { id: true, name: true, email: true, role: true, createdAt: true } as const;

async function issueTokens(userId: string, role: Parameters<typeof signAccessToken>[1]) {
  const r = newRefreshToken();
  await prisma.refreshToken.create({ data: { userId, tokenHash: r.hash, expiresAt: r.expiresAt } });
  return { accessToken: signAccessToken(userId, role), refreshToken: r.token, tokenType: "Bearer" };
}

export async function register(input: z.infer<typeof registerBody>) {
  if (await prisma.user.findUnique({ where: { email: input.email } })) throw conflict("An account with this email already exists");
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      name: input.name, email: input.email, passwordHash, role: input.role,
      ...(input.role === "EMPLOYER" ? { company: { create: input.company } } : {}),
    },
    select: publicUser,
  });
  return { user, ...(await issueTokens(user.id, user.role)) };
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  // Same message whether the email or the password is wrong, so emails cannot be guessed.
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw unauthorized("Wrong email or password");
  if (user.blocked) throw forbidden("This account is blocked");
  const { passwordHash: _omit, ...safe } = user;
  void _omit;
  return { user: { id: safe.id, name: safe.name, email: safe.email, role: safe.role, createdAt: safe.createdAt }, ...(await issueTokens(user.id, user.role)) };
}

/**
 * Rotation: every refresh gives a new refresh token and retires the old one.
 * If a retired token is used again, someone may have stolen it — log out every session of that user.
 */
export async function refresh(token: string) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!row) throw unauthorized("Invalid refresh token");
  if (row.revokedAt) {
    await prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    throw unauthorized("This refresh token was already used — please log in again");
  }
  if (row.expiresAt < new Date()) throw unauthorized("Refresh token expired — please log in again");
  if (row.user.blocked) throw forbidden("This account is blocked");
  await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  return issueTokens(row.userId, row.user.role);
}

export async function logout(token: string) {
  await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function me(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { ...publicUser, company: { select: { id: true, name: true, city: true, website: true, approved: true } } },
  });
}
