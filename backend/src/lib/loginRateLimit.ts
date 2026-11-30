import type { NextFunction, Request, Response } from "express";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const MAX_TRACKED_KEYS = 20_000;

type AttemptBucket = { attempts: number; expiresAt: number };
const attemptsByIp = new Map<string, AttemptBucket>();

function limitAttempts(request: Request, response: Response, next: NextFunction, clearOnSuccess: boolean) {
  const now = Date.now();
  const ip = request.ip ?? request.socket.remoteAddress ?? "unknown";
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const keys = [`ip:${ip}`, ...(email ? [`email:${email}`] : [])];
  let buckets = keys.map((key) => attemptsByIp.get(key));

  for (let index = 0; index < keys.length; index += 1) {
    let bucket = buckets[index];
    if (!bucket || bucket.expiresAt <= now) {
      if (attemptsByIp.size >= MAX_TRACKED_KEYS) {
        for (const [trackedKey, trackedBucket] of attemptsByIp) {
          if (trackedBucket.expiresAt <= now) attemptsByIp.delete(trackedKey);
        }
      }
      if (attemptsByIp.size >= MAX_TRACKED_KEYS) {
        response.status(503).json({ error: "Login is temporarily unavailable. Try again shortly." });
        return;
      }
      bucket = { attempts: 0, expiresAt: now + WINDOW_MS };
      attemptsByIp.set(keys[index]!, bucket);
      buckets[index] = bucket;
    }
  }

  const limitedBucket = buckets.find((bucket) => bucket!.attempts >= MAX_ATTEMPTS);
  if (limitedBucket) {
    response.setHeader("Retry-After", String(Math.ceil((limitedBucket.expiresAt - now) / 1000)));
    response.status(429).json({ error: "Too many login attempts. Try again later." });
    return;
  }

  buckets.forEach((bucket) => { bucket!.attempts += 1; });
  response.once("finish", () => {
    if (clearOnSuccess && response.statusCode < 400) keys.forEach((key) => attemptsByIp.delete(key));
  });
  next();
}

export function limitLoginAttempts(request: Request, response: Response, next: NextFunction) {
  limitAttempts(request, response, next, true);
}

export function limitRegistrationAttempts(request: Request, response: Response, next: NextFunction) {
  limitAttempts(request, response, next, false);
}
