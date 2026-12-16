import { useSyncExternalStore } from "react";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "CUSTOMER" | "BARBER";
  barberName: string | null;
};

// Empty by default: the API is called same-origin at /api, proxied to the backend
// by Vite in development and by a host rewrite in production. This keeps the auth
// cookie first-party, which Safari and Firefox require. Set VITE_API_URL only to
// call a backend origin directly.
const apiUrl = (import.meta.env.VITE_API_URL?.trim() ?? "")
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

export type SessionSnapshot = { user: SessionUser | null; ready: boolean; error: boolean };
let sessionSnapshot: SessionSnapshot = { user: null, ready: false, error: false };
const serverSnapshot: SessionSnapshot = { user: null, ready: false, error: false };
try { localStorage.removeItem("urban-session"); } catch { /* Storage can be unavailable in restricted browser contexts. */ }
const sessionListeners = new Set<() => void>();

function notifySessionChange() {
  sessionListeners.forEach((listener) => listener());
}

export const getSnapshot = () => sessionSnapshot;
export const getServerSnapshot = () => serverSnapshot;
export const useSession = () => useSyncExternalStore(subscribeToSession, getSnapshot, getServerSnapshot);

export const subscribeToSession = (listener: () => void) => {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
};

export const saveSession = (user: SessionUser) => {
  sessionSnapshot = { user, ready: true, error: false };
  notifySessionChange();
};

export const markSessionReady = () => {
  sessionSnapshot = { ...sessionSnapshot, ready: true, error: false };
  notifySessionChange();
};

export const markSessionError = () => {
  sessionSnapshot = { ...sessionSnapshot, ready: true, error: true };
  notifySessionChange();
};

export const clearSession = () => {
  sessionSnapshot = { user: null, ready: true, error: false };
  notifySessionChange();
};

// --- Backend wake-up -------------------------------------------------------
// The hosted backend sleeps when idle and can take up to a minute to cold-start.
// wakeBackend() polls /api/health until it answers; while that is in flight,
// api() calls wait for it instead of failing against a sleeping server.

export type BackendStatus = "checking" | "waking" | "ready" | "unreachable";
type BackendSnapshot = { status: BackendStatus; since: number };

const WAKE_DEADLINE_MS = 90_000;
const HEALTH_TIMEOUT_MS = 15_000;
const SLOW_AFTER_MS = 1_500;

let backendSnapshot: BackendSnapshot = { status: "checking", since: Date.now() };
const backendListeners = new Set<() => void>();
let wakePromise: Promise<boolean> | null = null;

function setBackendStatus(status: BackendStatus) {
  if (backendSnapshot.status === status) return;
  backendSnapshot = { status, since: Date.now() };
  backendListeners.forEach((listener) => listener());
}

const subscribeToBackend = (listener: () => void) => {
  backendListeners.add(listener);
  return () => backendListeners.delete(listener);
};
export const useBackendStatus = () => useSyncExternalStore(subscribeToBackend, () => backendSnapshot, () => backendSnapshot);

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function pingHealth() {
  try {
    const response = await fetch(`${apiUrl}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Resolves true once the backend answers its health check, false after the deadline. */
export function wakeBackend(): Promise<boolean> {
  if (wakePromise) return wakePromise;
  // A retry after a failure keeps the notice up instead of hiding it while "checking".
  if (backendSnapshot.status === "unreachable") setBackendStatus("waking");
  else if (backendSnapshot.status !== "ready") setBackendStatus("checking");

  wakePromise = (async () => {
    const startedAt = Date.now();
    // Only surface the wake-up UI if the first answer is slow, so warm loads never flash it.
    const slowTimer = setTimeout(() => {
      if (backendSnapshot.status === "checking") setBackendStatus("waking");
    }, SLOW_AFTER_MS);

    try {
      for (let attempt = 0; Date.now() - startedAt < WAKE_DEADLINE_MS; attempt++) {
        if (await pingHealth()) {
          setBackendStatus("ready");
          return true;
        }
        if (backendSnapshot.status === "checking") setBackendStatus("waking");
        await delay(Math.min(1_000 * 2 ** attempt, 5_000));
      }
      setBackendStatus("unreachable");
      return false;
    } finally {
      clearTimeout(slowTimer);
      wakePromise = null;
    }
  })();

  return wakePromise;
}

/** Waits for an in-flight wake-up, if any. Never rejects. */
const untilBackendSettled = () => wakePromise ?? Promise.resolve(true);

export async function api(path: string, options: RequestInit = {}) {
  await untilBackendSettled();
  const headers = new Headers(options.headers);

  if (options.body) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${apiUrl}/api${path}`, {
    ...options,
    headers,
    credentials: "include",
  });
  if (response.status === 401) clearSession();
  return response;
}

export async function refreshSession() {
  await untilBackendSettled();
  try {
    const response = await api("/auth/me", { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    if (response.status === 401) return;
    if (!response.ok) throw new Error("Session check failed");
    const result = await response.json() as { user: SessionUser | null };
    if (result.user) saveSession(result.user);
    else clearSession();
  } catch {
    markSessionError();
  }
}

/**
 * Resolves true once the server has cleared the auth cookie. Only the server can (it is
 * HttpOnly), so on failure the session stays: the visitor is in fact still logged in.
 */
export async function logout(): Promise<boolean> {
  try {
    const response = await api("/auth/logout", { method: "POST" });
    if (!response.ok) return false;
  } catch {
    return false;
  }
  clearSession();
  return true;
}

