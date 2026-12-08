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

export async function api(path: string, options: RequestInit = {}) {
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

export async function wakeBackend() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    await fetch(`${apiUrl}/api/health`, { signal: controller.signal });
  } catch {
    // The session check provides the user facing retry state.
  } finally {
    clearTimeout(timeout);
  }
}

export async function refreshSession() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await api("/auth/me", { signal: controller.signal });
    if (response.status === 401) return;
    if (!response.ok) throw new Error("Session check failed");
    const result = await response.json() as { user: SessionUser | null };
    if (result.user) saveSession(result.user);
    else clearSession();
  } catch {
    markSessionError();
  } finally {
    clearTimeout(timeout);
  }
}

export async function logout() {
  try {
    await api("/auth/logout", { method: "POST" });
  } finally {
    clearSession();
  }
}

