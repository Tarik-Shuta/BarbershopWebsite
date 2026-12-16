import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { clearAuthCookie, createToken, hashPassword, optionalAuth, setAuthCookie, verifyPassword, type AuthenticatedUser } from "../lib/auth.js";
import { DEMO_CUSTOMER, demoBarberName, isDemoMode, noteDemoActivity, refreshDemoDataIfStale } from "../lib/demo.js";
import { limitDemoLogins, limitLoginAttempts, limitRegistrationAttempts } from "../lib/loginRateLimit.js";
import { phoneSchema, validationMessage } from "../lib/phone.js";
import { prisma } from "../lib/prisma.js";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(6).max(128),
});

export const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(2).max(100),
  phone: phoneSchema,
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
    response.status(400).json({ error: validationMessage(parsed.error.issues, "Podaci za registraciju nisu ispravni"), details: parsed.error.issues });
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
      response.status(409).json({ error: "Račun sa ovim emailom već postoji" });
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
    response.status(400).json({ error: "Pogrešan email ili lozinka" });
    return;
  }

  const account = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { ...publicUserFields, passwordHash: true },
  });
  const passwordMatches = await verifyPassword(parsed.data.password, account?.passwordHash ?? "");
  if (!account || !passwordMatches) {
    response.status(401).json({ error: "Pogrešan email ili lozinka" });
    return;
  }

  const { passwordHash: _passwordHash, ...user } = account;
  sendAuthResponse(user, request, response);
});

export const demoLoginSchema = z.object({ role: z.enum(["customer", "barber"]) });

/** Whether the one-click demo accounts are offered (DEMO_MODE=true). */
authRouter.get("/demo", (_request, response) => {
  response.json({ enabled: isDemoMode() });
});

/** One-click sign-in as the demo customer or the demo barber; see lib/demo.ts. */
authRouter.post("/demo", limitDemoLogins, async (request, response) => {
  if (!isDemoMode()) {
    response.status(404).json({ error: "Ruta nije pronađena" });
    return;
  }
  const parsed = demoLoginSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Odaberite demo račun" });
    return;
  }

  try {
    await refreshDemoDataIfStale();
  } catch (error) {
    // Stale demo data beats no demo at all: log it and still sign the visitor in.
    console.error("Demo data reset failed:", error);
  }

  const user = await prisma.user.findFirst({
    where: parsed.data.role === "barber" ? { role: "BARBER", barberName: demoBarberName() } : { email: DEMO_CUSTOMER.email },
    select: publicUserFields,
  });
  if (!user) {
    response.status(503).json({ error: "Demo račun trenutno nije dostupan" });
    return;
  }
  noteDemoActivity(user);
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
