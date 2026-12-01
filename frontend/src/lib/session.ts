import { useSyncExternalStore } from "react";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "CUSTOMER" | "BARBER";
  barberName: string | null;
};

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const apiUrl = (configuredApiUrl || (import.meta.env.DEV ? "http://localhost:3000" : ""))
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

export type SessionSnapshot = { user: SessionUser | null; ready: boolean };
let sessionSnapshot: SessionSnapshot = { user: null, ready: false };
const serverSnapshot: SessionSnapshot = { user: null, ready: false };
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
  sessionSnapshot = { user, ready: true };
  notifySessionChange();
};

export const markSessionReady = () => {
  if (sessionSnapshot.ready) return;
  sessionSnapshot = { ...sessionSnapshot, ready: true };
  notifySessionChange();
};

export const clearSession = () => {
  sessionSnapshot = { user: null, ready: true };
  notifySessionChange();
};

export async function api(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);

  if (!apiUrl && import.meta.env.PROD) {
    throw new Error("VITE_API_URL is not configured for this frontend deployment");
  }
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

export async function logout() {
  try {
    await api("/auth/logout", { method: "POST" });
  } finally {
    clearSession();
  }
}

