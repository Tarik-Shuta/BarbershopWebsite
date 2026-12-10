import { randomBytes } from "node:crypto";
import type { BookingStatus, Prisma } from "@prisma/client";
import { hashPassword } from "./auth.js";
import { scheduleLockKey, takeLock } from "./locks.js";
import { prisma } from "./prisma.js";
import { CLOSED_WEEKDAYS, SERVICES } from "./shopConfig.js";

/**
 * Demo mode for the public showcase deployment. With DEMO_MODE=true, visitors can sign
 * in as a demo customer or as the demo barber with one click (POST /api/auth/demo).
 * The demo barber's schedule and the demo accounts' bookings are regenerated relative
 * to "now" whenever they are older than DEMO_REFRESH_INTERVAL_MS, so a visitor always
 * finds a lived-in dashboard instead of an empty or months-old one.
 *
 * A reset deletes, for the demo barber, every booking without an account (walk-ins),
 * every booking of a demo account, their time off and their weekly hours. Bookings of
 * real registered customers are kept. Never enable it on a real shop.
 */

const SHOP_TIME_ZONE = "Europe/Sarajevo";
export const DEMO_EMAIL_DOMAIN = "demo.urban-barbershop.local";
export const DEMO_CUSTOMER = { name: "Demo Klijent", email: `klijent@${DEMO_EMAIL_DOMAIN}`, phone: "+38761000111" };
/** Registered demo customers who own the generated requests, so the barber sees real account details. */
export const DEMO_GUESTS = [
  { name: "Amar Hodžić", email: `amar@${DEMO_EMAIL_DOMAIN}`, phone: "+38761234501" },
  { name: "Emir Begović", email: `emir@${DEMO_EMAIL_DOMAIN}`, phone: "+38762234502" },
  { name: "Dino Kovačević", email: `dino@${DEMO_EMAIL_DOMAIN}`, phone: "+38761234503" },
  { name: "Adnan Mehić", email: `adnan@${DEMO_EMAIL_DOMAIN}`, phone: "+38763234504" },
  { name: "Haris Delić", email: `haris@${DEMO_EMAIL_DOMAIN}`, phone: "+38761234505" },
];
/** Walk-ins and phone bookings the barber entered themselves: no account. */
const WALK_INS = [
  { name: "Kerim Alić", phone: "+38761555201" },
  { name: "Tarik Mujić", phone: "+38762555202" },
  { name: "Benjamin Hadžić", phone: "+38761555203" },
  { name: "Eldar Omerović", phone: "+38760555204" },
  { name: "Nedim Šabić", phone: "+38761555205" },
  { name: "Vedad Karić", phone: "+38762555206" },
];

export const DEMO_REFRESH_INTERVAL_MS = 3 * 60 * 60 * 1000;
const HISTORY_DAYS = 14;
const UPCOMING_DAYS = 7;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const isDemoMode = () => process.env.DEMO_MODE === "true";
export const demoBarberName = () => process.env.DEMO_BARBER?.trim() || "Harun";

// --- Shop-time calendar ----------------------------------------------------

const shopDateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const shopOffsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: SHOP_TIME_ZONE, timeZoneName: "longOffset" });

/** Calendar date ("YYYY-MM-DD") of an instant in shop time. */
export const shopDate = (instant: Date) => shopDateFormat.format(instant);

function shopOffsetMs(instant: Date) {
  const name = shopOffsetFormat.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!match) return 0;
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000;
}

/** The instant a shop wall-clock time ("HH:MM") happens on a shop date, DST included. */
export function shopInstant(date: string, time: string): Date {
  const wallClockAsUtc = new Date(`${date}T${time}:00Z`).getTime();
  const firstGuess = wallClockAsUtc - shopOffsetMs(new Date(wallClockAsUtc));
  return new Date(wallClockAsUtc - shopOffsetMs(new Date(firstGuess)));
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** 1 = Monday … 7 = Sunday. */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
const isOpen = (date: string) => !CLOSED_WEEKDAYS.includes(weekdayOf(date));

/** The first open shop day at or after (direction 1) or before (-1) today + offset. */
function openDay(today: string, offset: number, direction: 1 | -1 = offset < 0 ? -1 : 1) {
  let date = addDays(today, offset);
  while (!isOpen(date)) date = addDays(date, direction);
  return date;
}

const SLOT_TIMES = Array.from({ length: 20 }, (_, index) => `${String(10 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`);

// --- Plan ------------------------------------------------------------------

/** Small seeded PRNG, so one day's demo data looks varied but stays reproducible. */
function seededRandom(seedText: string) {
  let seed = 0;
  for (const character of seedText) seed = (Math.imul(seed, 31) + character.charCodeAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type DemoPerson = { id: string | null; name: string; phone: string };
export type DemoPlan = {
  bookings: Prisma.BookingCreateManyInput[];
  timeOff: Prisma.TimeOffCreateManyInput[];
};

/**
 * The demo barber's schedule around `now`: two weeks of history, a week of confirmed
 * appointments, open requests, an unseen customer cancellation and a time-off block,
 * plus the demo customer's own bookings. `taken` holds start times (ms) already used by
 * real bookings, which the plan never reuses. Pure, so it can be unit tested.
 */
export function planDemoData(input: { now: Date; barber: string; customer: DemoPerson; guests: DemoPerson[]; taken?: Iterable<number> }): DemoPlan {
  const { now, barber, customer, guests } = input;
  const today = shopDate(now);
  const random = seededRandom(`${today}:${barber}`);
  const pickFrom = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const shuffled = <T>(items: readonly T[]) => {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [copy[index], copy[other]] = [copy[other]!, copy[index]!];
    }
    return copy;
  };
  const used = new Set(input.taken ?? []);
  const bookings: Prisma.BookingCreateManyInput[] = [];

  const breakDay = openDay(today, 5);
  const timeOff = [{ barber, startsAt: shopInstant(breakDay, "13:00"), endsAt: shopInstant(breakDay, "15:00"), reason: "Stomatolog" }];
  const isBlocked = (instant: Date) => timeOff.some((block) => instant >= block.startsAt && instant < block.endsAt);

  /** A free slot on `date`, preferring `time`; null when the day is full. */
  function claimSlot(date: string, time?: string, notBefore?: Date): Date | null {
    const candidates = time ? [time, ...SLOT_TIMES] : shuffled(SLOT_TIMES);
    for (const candidate of candidates) {
      const instant = shopInstant(date, candidate);
      if (used.has(instant.getTime()) || isBlocked(instant) || (notBefore && instant <= notBefore)) continue;
      used.add(instant.getTime());
      return instant;
    }
    return null;
  }

  const createdBefore = (startsAt: Date) =>
    new Date(Math.min(startsAt.getTime() - 2 * DAY, now.getTime() - (2 + Math.floor(random() * 40)) * HOUR));

  function add(person: DemoPerson, startsAt: Date | null, fields: Partial<Prisma.BookingCreateManyInput> & { status: BookingStatus }) {
    if (!startsAt) return;
    bookings.push({
      name: person.name,
      phone: person.phone,
      barber,
      service: pickFrom(SERVICES).name,
      startsAt,
      userId: person.id,
      createdAt: createdBefore(startsAt),
      ...fields,
    });
  }

  // The demo customer: history, one confirmed and one pending visit, and a visit the
  // barber had to cancel. Two active bookings leave room to book one more.
  const soon = new Date(now.getTime() + HOUR);
  add(customer, claimSlot(openDay(today, -12), "17:00"), { status: "CONFIRMED", service: "Šišanje + brada" });
  add(customer, claimSlot(openDay(today, -5), "11:30"), { status: "CONFIRMED", service: "Šišanje" });
  add(customer, claimSlot(openDay(today, 2), "16:00", soon), { status: "CONFIRMED", service: "Urban Classic" });
  add(customer, claimSlot(openDay(today, 4), "12:30", soon), { status: "PENDING", service: "Šišanje", notes: "Malo kraće sa strane, molim." });
  const cancelledAt = new Date(now.getTime() - 20 * HOUR);
  add(customer, claimSlot(openDay(today, 3), "18:00", soon), {
    status: "CANCELLED",
    service: "Brada",
    cancelledAt,
    cancelledBy: "BARBER",
    cancellationReason: "Nisam u mogućnosti raditi u to vrijeme. Izvinjavam se, odaberite drugi termin.",
    cancellationSeenAt: cancelledAt,
  });

  // Requests waiting for the barber's decision, and a cancellation they have not seen yet.
  [1, 2, 6].forEach((offset, index) => {
    add(guests[index % guests.length]!, claimSlot(openDay(today, offset), undefined, soon), {
      status: "PENDING",
      createdAt: new Date(now.getTime() - (index + 1) * 3 * HOUR),
      ...(index === 0 ? { notes: "Ako može, fade na nulu." } : {}),
    });
  });
  const customerCancelledAt = new Date(now.getTime() - 2 * HOUR);
  add(guests[3 % guests.length]!, claimSlot(openDay(today, 3), undefined, soon), {
    status: "CANCELLED",
    cancelledAt: customerCancelledAt,
    cancelledBy: "CUSTOMER",
    createdAt: new Date(customerCancelledAt.getTime() - 2 * DAY),
  });

  // Confirmed appointments filling the past two weeks and the week ahead.
  for (let offset = -HISTORY_DAYS; offset <= UPCOMING_DAYS; offset++) {
    const date = addDays(today, offset);
    if (!isOpen(date)) continue;
    const count = offset <= 0 ? 4 + Math.floor(random() * 4) : Math.max(1, 6 - Math.ceil(offset / 2) - Math.floor(random() * 2));
    for (let index = 0; index < count; index++) {
      const person = random() < 0.65 ? pickFrom(guests) : { id: null, ...pickFrom(WALK_INS) };
      add(person, claimSlot(date), { status: "CONFIRMED" });
    }
  }

  bookings.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  return { bookings, timeOff };
}

/** The window of start times a plan can touch, for looking up bookings it must avoid. */
export function demoWindow(now: Date) {
  const today = shopDate(now);
  return { from: shopInstant(addDays(today, -HISTORY_DAYS - 7), "00:00"), to: shopInstant(addDays(today, UPCOMING_DAYS + 7), "00:00") };
}

// --- Database --------------------------------------------------------------

async function ensureDemoUser(person: { name: string; email: string; phone: string }) {
  const existing = await prisma.user.findUnique({ where: { email: person.email }, select: { id: true, name: true, phone: true } });
  if (existing) return existing;
  // Demo accounts are only reachable through the demo login: their password is random and discarded.
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  return prisma.user.upsert({
    where: { email: person.email },
    update: {},
    create: { ...person, passwordHash, role: "CUSTOMER" },
    select: { id: true, name: true, phone: true },
  });
}

/** Wipes and regenerates the demo barber's schedule and the demo accounts' bookings. */
export async function resetDemoData(now = new Date()) {
  const barber = demoBarberName();
  const barberAccount = await prisma.user.findFirst({ where: { role: "BARBER", barberName: barber }, select: { id: true } });
  if (!barberAccount) throw new Error(`Demo barber "${barber}" does not exist. Create the barber account or set DEMO_BARBER.`);

  const customer = await ensureDemoUser(DEMO_CUSTOMER);
  const guests: DemoPerson[] = [];
  for (const guest of DEMO_GUESTS) guests.push(await ensureDemoUser(guest));
  const demoUserIds = [customer.id, ...guests.map(({ id }) => id!)];

  await prisma.$transaction(async (transaction) => {
    // Exclusive schedule lock: no booking for this barber is inserted while the plan is
    // laid out around the bookings that stay (see lib/locks.ts).
    await takeLock(transaction, scheduleLockKey(barber));
    await transaction.booking.deleteMany({ where: { OR: [{ userId: { in: demoUserIds } }, { barber, userId: null }] } });
    await transaction.timeOff.deleteMany({ where: { barber } });
    await transaction.workingHours.deleteMany({ where: { barber } });

    const { from, to } = demoWindow(now);
    const kept = await transaction.booking.findMany({ where: { barber, startsAt: { gte: from, lt: to } }, select: { startsAt: true } });
    const plan = planDemoData({ now, barber, customer, guests, taken: kept.map(({ startsAt }) => startsAt.getTime()) });
    await transaction.booking.createMany({ data: plan.bookings, skipDuplicates: true });
    await transaction.timeOff.createMany({ data: plan.timeOff });
  }, { maxWait: 10_000, timeout: 30_000 });
}

let lastResetAt = 0;
let resetInFlight: Promise<void> | null = null;

/**
 * Regenerates the demo data when it is older than DEMO_REFRESH_INTERVAL_MS (or this
 * process has not done it yet, e.g. after the free host's cold start). Concurrent
 * demo logins share one reset.
 */
export function refreshDemoDataIfStale(): Promise<void> {
  if (resetInFlight) return resetInFlight;
  if (Date.now() - lastResetAt < DEMO_REFRESH_INTERVAL_MS) return Promise.resolve();
  resetInFlight = resetDemoData()
    .then(() => { lastResetAt = Date.now(); })
    .finally(() => { resetInFlight = null; });
  return resetInFlight;
}
