// End-to-end tests run the real backend against a throwaway local database.
// backend/.env may point at the hosted database: these values are always passed
// explicitly, and the setup refuses any database that isn't a local *_e2e one.

export const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:54329/urban_e2e";
export const BACKEND_PORT = 3100;
export const FRONTEND_PORT = 5174;
export const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;
export const SEED_PASSWORD = "e2e-password";

export const backendEnv = {
  DATABASE_URL,
  PORT: String(BACKEND_PORT),
  FRONTEND_URL,
  AUTH_SECRET: "e2e-only-secret-that-is-at-least-32-bytes-long",
  DEMO_MODE: "false",
  SEED_PASSWORD,
};

export function assertLocalTestDatabase(url: string) {
  const { hostname, pathname } = new URL(url);
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname) || !pathname.endsWith("_e2e")) {
    throw new Error(`Refusing to run end-to-end tests against ${hostname}${pathname}: use a local database whose name ends in _e2e.`);
  }
}
