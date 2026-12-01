import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { clearAuthCookie, createToken, hashPassword, optionalAuth, requireAuth, setAuthCookie, verifyPassword, type AuthenticatedUser } from "../lib/auth.js";
import { limitLoginAttempts, limitRegistrationAttempts } from "../lib/loginRateLimit.js";
import { prisma } from "../lib/prisma.js";

const credentialsSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(6).max(128),
});

export const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(6).max(30),
});

const publicUserFields = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  barberName: true,
} satisfies Prisma.UserSelect;

function sendAuthResponse(user: AuthenticatedUser, request: import("express").Request, response: import("express").Response) {
  setAuthCookie(request, response, createToken(user));
  response.json({ user });
}

export const authRouter = Router();

authRouter.post("/register", limitRegistrationAttempts, async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid registration details", details: parsed.error.issues });
    return;
  }

  let user;
  try {
    user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        passwordHash: await hashPassword(parsed.data.password),
      },
      select: publicUserFields,
    });
  } catch (error) {
    if (isDuplicateEmail(error)) {
      response.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    throw error;
  }
  setAuthCookie(request, response, createToken(user));
  response.status(201).json({ user });
});

authRouter.post("/login", limitLoginAttempts, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid email or password" });
    return;
  }

  const account = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { ...publicUserFields, passwordHash: true },
  });
  const passwordMatches = await verifyPassword(parsed.data.password, account?.passwordHash ?? "unknown-user-dummy-salt:");
  if (!account || !passwordMatches) {
    response.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const { passwordHash: _passwordHash, ...user } = account;
  sendAuthResponse(user, request, response);
});

authRouter.post("/logout", (request, response) => {
  clearAuthCookie(request, response);
  response.status(204).end();
});

function isDuplicateEmail(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

authRouter.get("/me", optionalAuth, (request, response) => {
  response.json({ user: request.user ?? null });
});
