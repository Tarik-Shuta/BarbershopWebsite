/**
 * When a demo account was last used, so the demo data can be refreshed for a new visitor
 * once the previous one has left. In memory: a restart counts as "nobody has been here".
 * Kept apart from lib/demo.ts so lib/auth.ts can record activity without an import cycle.
 */

export const DEMO_EMAIL_DOMAIN = "demo.urban-barbershop.local";

export const isDemoMode = () => process.env.DEMO_MODE === "true";
export const demoBarberName = () => process.env.DEMO_BARBER?.trim() || "Harun";

export const isDemoAccount = (user: { email: string; barberName: string | null }) =>
  user.email.endsWith(`@${DEMO_EMAIL_DOMAIN}`) || user.barberName === demoBarberName();

let lastActivityAt = 0;

/** Called for every authenticated request; only demo accounts in demo mode count. */
export function noteDemoActivity(user: { email: string; barberName: string | null }, now = Date.now()) {
  if (isDemoMode() && isDemoAccount(user)) lastActivityAt = now;
}

export const lastDemoActivityAt = () => lastActivityAt;
