import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { noteDemoActivity } from "./demoActivity.js";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";
import { getFrontendUrls } from "./config.js";

const scrypt = promisify(scryptCallback);
let dummyPasswordHash: Promise<string> | undefined;
const tokenSecret = process.env.AUTH_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "development-only-secret-change-me");
if (!tokenSecret) throw new Error("AUTH_SECRET must be set in production");
if (process.env.NODE_ENV === "production" && Buffer.byteLength(tokenSecret) < 32) {
  throw new Error("AUTH_SECRET must be at least 32 bytes in production");
}
const AUTH_COOKIE = "urban_auth";
const AUTH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

// The frontend reaches the API through a same-origin /api proxy (Vite in dev, a
// host rewrite in production), so this is a first-party cookie and Lax suffices.
// SameSite=None cross-site cookies are blocked by Safari and partitioned by Firefox.
function authCookie(token: string, secure: boolean, maxAge = AUTH_COOKIE_MAX_AGE) {
  const secureAttribute = secure ? "; Secure" : "";
  return `${AUTH_COOKIE}=${token}; HttpOnly; Path=/api; SameSite=Lax; Max-Age=${maxAge}${secureAttribute}`;
}

export function setAuthCookie(request: Request, response: Response, token: string) {
  response.append("Set-Cookie", authCookie(token, request.secure));
}

export function clearAuthCookie(request: Request, response: Response) {
  response.append("Set-Cookie", authCookie("", request.secure, 0));
}

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "CUSTOMER" | "BARBER";
  barberName: string | null;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function sign(value: string) {
  return createHmac("sha256", tokenSecret).update(value).digest("base64url");
}

function hasValidSignature(payload: string, signature: string) {
  const supplied = Buffer.from(signature, "base64url");
  const expected = Buffer.from(sign(payload), "base64url");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("base64url");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("base64url")}`;
}

export async function verifyPassword(password: string, storedHash: string) {
  if (!storedHash) {
    dummyPasswordHash ??= hashPassword("unknown-user-dummy-password");
    await verifyPassword(password, await dummyPasswordHash);
    return false;
  }
  const [salt, stored] = storedHash.split(":");
  if (!salt || !stored) return false;

  const actual = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(stored, "base64url");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createToken(user: AuthenticatedUser) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, exp: Date.now() + 1000 * 60 * 60 * 24 * 7 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export async function requireAuth(request: Request, response: Response, next: NextFunction) {
  const bearerToken = request.header("authorization")?.replace(/^Bearer\s+/i, "");
  const cookieToken = request.headers.cookie
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${AUTH_COOKIE}=`))
    ?.slice(AUTH_COOKIE.length + 1);
  const token = bearerToken || cookieToken;

  if (!bearerToken && cookieToken && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const origin = request.header("origin");
    const allowedOrigins = getFrontendUrls();
    if (!origin || !allowedOrigins.includes(origin)) {
      response.status(403).json({ error: "Zahtjev nije dozvoljen sa ove adrese" });
      return;
    }
  }

  if (!token) {
    response.status(401).json({ error: "Potrebna je prijava" });
    return;
  }

  const [payload, signature] = token.split(".");
  if (!payload || !signature || !hasValidSignature(payload, signature)) {
    response.status(401).json({ error: "Prijava nije važeća. Prijavite se ponovo." });
    return;
  }

  let decoded: { id?: string; exp?: number };
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id?: string; exp?: number };
  } catch {
    response.status(401).json({ error: "Prijava je istekla ili nije važeća. Prijavite se ponovo." });
    return;
  }

  if (!decoded.id || !decoded.exp || decoded.exp < Date.now()) {
    response.status(401).json({ error: "Prijava je istekla ili nije važeća. Prijavite se ponovo." });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: { id: true, name: true, email: true, phone: true, role: true, barberName: true },
  });
  if (!user) {
    response.status(401).json({ error: "Prijava je istekla ili nije važeća. Prijavite se ponovo." });
    return;
  }

  request.user = user;
  noteDemoActivity(user);
  next();
}

export async function optionalAuth(request: Request, response: Response, next: NextFunction) {
  const hasBearerToken = Boolean(request.header("authorization")?.replace(/^Bearer\s+/i, ""));
  const hasCookieToken = request.headers.cookie
    ?.split(";")
    .some((cookie) => cookie.trim().startsWith(`${AUTH_COOKIE}=`));

  if (!hasBearerToken && !hasCookieToken) {
    next();
    return;
  }

  await requireAuth(request, response, next);
}

export function requireBarber(request: Request, response: Response, next: NextFunction) {
  if (request.user?.role !== "BARBER" || !request.user.barberName) {
    response.status(403).json({ error: "Pristup je dozvoljen samo barberima" });
    return;
  }
  next();
}
