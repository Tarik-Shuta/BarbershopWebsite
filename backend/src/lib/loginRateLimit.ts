import type { NextFunction, Request, Response } from "express";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const MAX_EMAIL_ATTEMPTS = 100;
/** Demo logins need no password, so this only guards against hammering the endpoint. */
const MAX_DEMO_LOGINS = 60;
const MAX_TRACKED_KEYS = 20_000;

type AttemptBucket = { attempts: number; expiresAt: number };
const attemptsByIp = new Map<string, AttemptBucket>();

function limitAttempts(request: Request, response: Response, next: NextFunction, scope: "login" | "register" | "demo", clearOnSuccess: boolean, maxPerIp = MAX_ATTEMPTS) {
  const now = Date.now();
  const ip = request.ip ?? request.socket.remoteAddress ?? "unknown";
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const keys = [`${scope}:ip:${ip}`, ...(email ? [`${scope}:email:${email}`] : [])];
  const thresholds = [maxPerIp, MAX_EMAIL_ATTEMPTS];
  const buckets = keys.map((key) => {
    const bucket = attemptsByIp.get(key);
    return bucket && bucket.expiresAt > now ? bucket : undefined;
  });

  const limitedIndex = buckets.findIndex((bucket, index) => bucket && bucket.attempts >= thresholds[index]!);
  if (limitedIndex !== -1) {
    const limitedBucket = buckets[limitedIndex]!;
    response.setHeader("Retry-After", String(Math.ceil((limitedBucket.expiresAt - now) / 1000)));
    response.status(429).json({ error: `Previše pokušaja ${scope === "register" ? "registracije" : "prijave"}. Pokušajte ponovo kasnije.` });
    return;
  }

  for (let index = 0; index < keys.length; index += 1) {
    if (buckets[index]) continue;
    for (const [trackedKey, trackedBucket] of attemptsByIp) {
      if (trackedBucket.expiresAt <= now) attemptsByIp.delete(trackedKey);
    }
    if (attemptsByIp.size >= MAX_TRACKED_KEYS) {
      response.status(503).json({ error: "Usluga je privremeno nedostupna. Pokušajte ponovo uskoro." });
      return;
    }
    const bucket = { attempts: 0, expiresAt: now + WINDOW_MS };
    attemptsByIp.set(keys[index]!, bucket);
    buckets[index] = bucket;
  }

  buckets.forEach((bucket) => { bucket!.attempts += 1; });
  response.once("finish", () => {
    if (clearOnSuccess && response.statusCode < 400) keys.forEach((key) => attemptsByIp.delete(key));
  });
  next();
}

export function limitLoginAttempts(request: Request, response: Response, next: NextFunction) {
  limitAttempts(request, response, next, "login", true);
}

export function limitRegistrationAttempts(request: Request, response: Response, next: NextFunction) {
  limitAttempts(request, response, next, "register", false);
}

/** Counted apart from password logins: a demo login always succeeds, so it must never reset their limit. */
export function limitDemoLogins(request: Request, response: Response, next: NextFunction) {
  limitAttempts(request, response, next, "demo", false, MAX_DEMO_LOGINS);
}
