import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DATABASE_URL, assertLocalTestDatabase, backendEnv } from "./env.ts";

const backendDir = fileURLToPath(new URL("../../backend/", import.meta.url));

/** Brings the e2e database to the latest schema, empties it and seeds the barbers and a customer. */
export default function globalSetup() {
  assertLocalTestDatabase(DATABASE_URL);
  const run = (args: string[], input?: string) =>
    execFileSync("npx", args, { cwd: backendDir, env: { ...process.env, ...backendEnv }, input, stdio: [input ? "pipe" : "ignore", "inherit", "inherit"] });

  run(["prisma", "migrate", "deploy"]);
  run(
    ["prisma", "db", "execute", "--url", DATABASE_URL, "--stdin"],
    'TRUNCATE "Booking", "TimeOff", "WorkingHours", "User" RESTART IDENTITY CASCADE;',
  );
  run(["tsx", "prisma/seed.ts"]);
}
