import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { scheduleLockKey, takeLock } from "../lib/locks.js";
import { CLOSED_DAY_ERROR, isShopClosedDay, isWithinWorkingHours, loadWeek, mergeRanges, outsideHoursRanges } from "../lib/workingHours.js";
import { requireAuth, requireBarber } from "../lib/auth.js";
import { isCancellable, isValidBookingSlot, isWithinBookingHorizon } from "../lib/slots.js";
import { BOOKING_HORIZON_DAYS, CANCELLATION_CUTOFF_HOURS, MAX_ACTIVE_BOOKINGS_PER_USER, SERVICES } from "../lib/shopConfig.js";
import { phoneSchema, validationMessage } from "../lib/phone.js";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED"] as const;
const MAX_AVAILABILITY_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const SLOT_TAKEN_ERROR = "Ovaj termin je upravo zauzet. Odaberite drugi.";
const TIME_OFF_ERROR = "Barber ne radi u ovom terminu. Odaberite drugi.";

/** Bosnian agreement for hours: 1 sat, 2 sata, 5 sati, 21 sat. */
export function hoursLabel(hours: number) {
  const last = hours % 10, lastTwo = hours % 100;
  if (last === 1 && lastTwo !== 11) return `${hours} sat`;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${hours} sata`;
  return `${hours} sati`;
}

/**
 * Requests nobody answered before their start time become EXPIRED, so the customer
 * gets a clear answer instead of a request that silently vanishes. Run lazily before
 * reads that show requests; the (startsAt, status) index keeps it cheap.
 */
export async function expireStaleRequests(now = new Date()) {
  await prisma.booking.updateMany({ where: { status: "PENDING", startsAt: { lt: now } }, data: { status: "EXPIRED" } });
}

/** True when the barber does not work at startsAt: outside their weekly hours, or on time off. */
async function isBarberOff(transaction: Prisma.TransactionClient, barber: string, startsAt: Date) {
  if (!isWithinWorkingHours(await loadWeek(transaction, barber), startsAt)) return true;
  const block = await transaction.timeOff.findFirst({
    where: { barber, startsAt: { lte: startsAt }, endsAt: { gt: startsAt } },
    select: { id: true },
  });
  return block !== null;
}

/** The Booking_active_slot_key partial unique index rejected a second active booking for the slot. */
function isSlotUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export const createBookingSchema = z.object({
  barber: z.string().trim().min(1).max(100),
  service: z.string().trim().min(1).max(100),
  startsAt: z.iso.datetime({ offset: true }),
  notes: z.string().trim().max(1000).optional(),
});

export const bookingsRouter = Router();

const decisionSchema = z.object({ status: z.enum(["CONFIRMED", "DECLINED"]) });

bookingsRouter.get("/availability", async (request, response) => {
  const parsed = z.object({ barber: z.string().min(1), from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }) }).safeParse(request.query);
  if (!parsed.success) { response.status(400).json({ error: "Odaberite barbera i datum" }); return; }
  const dayStart = new Date(parsed.data.from);
  const dayEnd = new Date(parsed.data.to);
  const windowMs = dayEnd.getTime() - dayStart.getTime();
  if (!(windowMs > 0 && windowMs <= MAX_AVAILABILITY_WINDOW_MS)) { response.status(400).json({ error: "Odaberite ispravan dan" }); return; }
  const barberExists = await prisma.user.findFirst({ where: { role: "BARBER", barberName: parsed.data.barber }, select: { id: true } });
  if (!barberExists) { response.status(400).json({ error: "Odaberite ispravnog barbera" }); return; }
  const [bookings, timeOff, week] = await Promise.all([
    prisma.booking.findMany({
      where: { barber: parsed.data.barber, startsAt: { gte: dayStart, lt: dayEnd }, status: { in: [...ACTIVE_STATUSES] } },
      select: { startsAt: true },
    }),
    // Only the ranges: the barber's reason stays private.
    prisma.timeOff.findMany({
      where: { barber: parsed.data.barber, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
      select: { startsAt: true, endsAt: true },
      orderBy: { startsAt: "asc" },
    }),
    loadWeek(prisma, parsed.data.barber),
  ]);
  // Time off and hours outside the barber's regular week, merged into one list of ranges.
  const blocked = mergeRanges([...timeOff, ...outsideHoursRanges(week, dayStart, dayEnd)]);
  response.json({
    booked: bookings.map(({ startsAt }) => startsAt.toISOString()),
    blocked: blocked.map(({ startsAt, endsAt }) => ({ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() })),
  });
});

bookingsRouter.post("/", requireAuth, async (request, response) => {
  const parsed = createBookingSchema.safeParse(request.body);

  if (!parsed.success) {
    response.status(400).json({ error: "Podaci za rezervaciju nisu ispravni", details: parsed.error.issues });
    return;
  }

  const barberExists = await prisma.user.findFirst({ where: { role: "BARBER", barberName: parsed.data.barber }, select: { id: true } });
  const validService = SERVICES.some(({ name }) => name === parsed.data.service);
  if (!barberExists || !validService) { response.status(400).json({ error: "Podaci za rezervaciju nisu ispravni" }); return; }

  const startsAt = new Date(parsed.data.startsAt);
  if (!isValidBookingSlot(startsAt)) {
    response.status(400).json({ error: "Odaberite budući termin od 30 minuta između 10:00 i 20:00" });
    return;
  }
  if (isShopClosedDay(startsAt)) {
    response.status(400).json({ error: CLOSED_DAY_ERROR });
    return;
  }

  if (!isWithinBookingHorizon(startsAt)) {
    response.status(400).json({ error: `Termin možete rezervisati najviše ${BOOKING_HORIZON_DAYS} dana unaprijed` });
    return;
  }

  const account = request.user;
  if (!account) {
    response.status(401).json({ error: "Potrebna je prijava" });
    return;
  }

  let result;
  try {
    result = await prisma.$transaction(async (transaction) => {
      // Lock order is always user, then schedule, then slot (see lib/locks.ts).
      // The user lock makes the active-booking count and the insert atomic per account.
      await takeLock(transaction, ["user", account.id]);
      const activeBookings = await transaction.booking.count({
        where: { userId: account.id, status: { in: [...ACTIVE_STATUSES] }, startsAt: { gt: new Date() } },
      });
      if (activeBookings >= MAX_ACTIVE_BOOKINGS_PER_USER) return { kind: "limit" } as const;

      // The shared schedule lock keeps new time off from landing between this check and the insert.
      await takeLock(transaction, scheduleLockKey(parsed.data.barber), "shared");
      if (await isBarberOff(transaction, parsed.data.barber, startsAt)) return { kind: "off" } as const;

      // Serialize booking attempts for this barber and exact time. The transaction
      // lock stays held until the conflict check and insert have both completed.
      await takeLock(transaction, [parsed.data.barber, startsAt.toISOString()]);
      const conflict = await transaction.booking.findFirst({
        where: { barber: parsed.data.barber, startsAt, status: { in: [...ACTIVE_STATUSES] } },
        select: { id: true },
      });
      if (conflict) return { kind: "taken" } as const;

      const booking = await transaction.booking.create({
        data: {
          name: account.name,
          phone: account.phone,
          barber: parsed.data.barber,
          service: parsed.data.service,
          startsAt,
          notes: parsed.data.notes ?? null,
          userId: account.id,
        },
        select: {
          id: true,
          name: true,
          barber: true,
          service: true,
          startsAt: true,
          status: true,
          createdAt: true,
        },
      });
      return { kind: "created", booking } as const;
    });
  } catch (error) {
    if (!isSlotUniqueViolation(error)) throw error;
    result = { kind: "taken" } as const;
  }

  if (result.kind === "limit") {
    response.status(409).json({ error: `Možete imati najviše ${MAX_ACTIVE_BOOKINGS_PER_USER} aktivne rezervacije. Otkažite neki od njih na svom profilu ili sačekajte da prođe.` });
    return;
  }
  if (result.kind === "off") {
    response.status(409).json({ error: TIME_OFF_ERROR });
    return;
  }
  if (result.kind === "taken") {
    response.status(409).json({ error: SLOT_TAKEN_ERROR });
    return;
  }

  const { booking } = result;
  response.status(201).json({ booking });
});

export const barberBookingSchema = createBookingSchema.omit({ barber: true }).extend({
  name: z.string().trim().min(1).max(100),
  phone: phoneSchema,
});

bookingsRouter.post("/for-customer", requireAuth, requireBarber, async (request, response) => {
  const parsed = barberBookingSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: validationMessage(parsed.error.issues, "Podaci za rezervaciju nisu ispravni"), details: parsed.error.issues });
    return;
  }
  if (!SERVICES.some(({ name }) => name === parsed.data.service)) {
    response.status(400).json({ error: "Podaci za rezervaciju nisu ispravni" });
    return;
  }
  const barber = request.user!.barberName!;
  const startsAt = new Date(parsed.data.startsAt);
  if (!isValidBookingSlot(startsAt)) {
    response.status(400).json({ error: "Odaberite budući termin od 30 minuta između 10:00 i 20:00" });
    return;
  }
  if (isShopClosedDay(startsAt)) {
    response.status(400).json({ error: CLOSED_DAY_ERROR });
    return;
  }
  let result;
  try {
    result = await prisma.$transaction(async (transaction) => {
      await takeLock(transaction, scheduleLockKey(barber), "shared");
      if (await isBarberOff(transaction, barber, startsAt)) return { kind: "off" } as const;
      await takeLock(transaction, [barber, startsAt.toISOString()]);
      const conflict = await transaction.booking.findFirst({
        where: { barber, startsAt, status: { in: [...ACTIVE_STATUSES] } }, select: { id: true },
      });
      if (conflict) return { kind: "taken" } as const;
      const booking = await transaction.booking.create({
        data: { name: parsed.data.name, phone: parsed.data.phone, barber, service: parsed.data.service, startsAt, notes: parsed.data.notes ?? null, status: "CONFIRMED" },
      });
      return { kind: "created", booking } as const;
    });
  } catch (error) {
    if (!isSlotUniqueViolation(error)) throw error;
    result = { kind: "taken" } as const;
  }
  if (result.kind === "off") {
    response.status(409).json({ error: "Ovaj termin je u vašem neradnom vremenu. Uklonite ga ili odaberite drugi termin." });
    return;
  }
  if (result.kind === "taken") {
    response.status(409).json({ error: SLOT_TAKEN_ERROR });
    return;
  }
  response.status(201).json({ booking: result.booking });
});

bookingsRouter.get("/mine", requireAuth, async (request, response) => {
  await expireStaleRequests();
  const bookings = await prisma.booking.findMany({ where: { userId: request.user!.id }, orderBy: { startsAt: "asc" } });
  response.json({ bookings });
});

bookingsRouter.get("/queue", requireAuth, requireBarber, async (request, response) => {
  await expireStaleRequests();
  const bookings = await prisma.booking.findMany({
    where: {
      barber: request.user!.barberName!,
      status: "PENDING",
      startsAt: { gte: new Date() },
    },
    include: { user: { select: { email: true } } }, orderBy: { startsAt: "asc" },
  });
  response.json({ bookings });
});

bookingsRouter.get("/history", requireAuth, requireBarber, async (request, response) => {
  const bookings = await prisma.booking.findMany({
    where: {
      barber: request.user!.barberName!,
      status: "CONFIRMED",
      startsAt: { lt: new Date() },
    },
    orderBy: { startsAt: "desc" },
    take: 50,
  });
  response.json({ bookings });
});

bookingsRouter.get("/schedule", requireAuth, requireBarber, async (request, response) => {
  const parsed = z.object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
  }).safeParse(request.query);
  if (!parsed.success || new Date(parsed.data.to) <= new Date(parsed.data.from)) {
    response.status(400).json({ error: "Odaberite ispravan dan" });
    return;
  }

  const bookings = await prisma.booking.findMany({
    where: {
      barber: request.user!.barberName!,
      status: "CONFIRMED",
      startsAt: { gte: new Date(parsed.data.from), lt: new Date(parsed.data.to) },
    },
    include: { user: { select: { email: true } } },
    orderBy: { startsAt: "asc" },
  });
  response.json({ bookings });
});

/** Upcoming slots customers cancelled that the barber has not acknowledged yet, newest cancellation first. */
bookingsRouter.get("/cancellations", requireAuth, requireBarber, async (request, response) => {
  const bookings = await prisma.booking.findMany({
    where: { barber: request.user!.barberName!, status: "CANCELLED", cancellationSeenAt: null, startsAt: { gte: new Date() } },
    select: { id: true, name: true, phone: true, service: true, startsAt: true, cancelledAt: true },
    orderBy: [{ cancelledAt: "desc" }, { startsAt: "asc" }],
    take: 50,
  });
  response.json({ bookings });
});

// Takes the ids the barber was shown, so a cancellation that arrives meanwhile stays unseen.
export const cancellationsSeenSchema = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(50) });

bookingsRouter.post("/cancellations/seen", requireAuth, requireBarber, async (request, response) => {
  const parsed = cancellationsSeenSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Odaberite otkazane termine" }); return; }
  const result = await prisma.booking.updateMany({
    where: { id: { in: parsed.data.ids }, barber: request.user!.barberName!, status: "CANCELLED", cancellationSeenAt: null },
    data: { cancellationSeenAt: new Date() },
  });
  response.json({ updated: result.count });
});

export const cancelSchema = z.object({ reason: z.string().trim().max(300).optional() });

function bookingIdParam(request: import("express").Request) {
  return Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
}

/**
 * Customers cancel their own active bookings up to CANCELLATION_CUTOFF_HOURS before
 * the start. Barbers cancel any of their active future bookings, with an optional
 * reason the customer sees on their profile.
 */
bookingsRouter.patch("/:id/cancel", requireAuth, async (request, response) => {
  const account = request.user!;
  const parsed = cancelSchema.safeParse(request.body ?? {});
  if (!parsed.success) { response.status(400).json({ error: "Razlog otkazivanja može imati najviše 300 znakova" }); return; }
  const bookingId = bookingIdParam(request);
  if (!bookingId) { response.status(404).json({ error: "Rezervacija nije pronađena" }); return; }

  const now = new Date();
  const byBarber = account.role === "BARBER";
  if (byBarber && !account.barberName) { response.status(403).json({ error: "Pristup je dozvoljen samo barberima" }); return; }
  const owner = byBarber ? { barber: account.barberName! } : { userId: account.id };
  const earliestStart = byBarber ? now : new Date(now.getTime() + CANCELLATION_CUTOFF_HOURS * 60 * 60 * 1000);

  // One conditional update: ownership, active status and timing are checked
  // atomically, so a concurrent decision or cancellation is never overwritten.
  const result = await prisma.booking.updateMany({
    where: { id: bookingId, ...owner, status: { in: [...ACTIVE_STATUSES] }, startsAt: { gte: earliestStart } },
    data: {
      status: "CANCELLED",
      cancelledAt: now,
      cancelledBy: account.role,
      cancellationReason: byBarber ? parsed.data.reason || null : null,
      // The barber's own cancellations never show up as notices on their dashboard.
      cancellationSeenAt: byBarber ? now : null,
    },
  });

  if (result.count === 0) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, ...owner }, select: { status: true, startsAt: true } });
    if (!booking) { response.status(404).json({ error: "Rezervacija nije pronađena" }); return; }
    if (booking.status === "CANCELLED") { response.status(409).json({ error: "Ovaj termin je već otkazan" }); return; }
    if (booking.status === "DECLINED") { response.status(409).json({ error: "Ovaj termin je odbijen i ne može se otkazati" }); return; }
    if (booking.status === "EXPIRED" || booking.startsAt < now) { response.status(409).json({ error: "Ovaj termin je već prošao" }); return; }
    if (!byBarber && !isCancellable(booking.startsAt, now)) {
      response.status(409).json({ error: `Termin se može otkazati najkasnije ${hoursLabel(CANCELLATION_CUTOFF_HOURS)} prije početka. Nazovite nas.` });
      return;
    }
    response.status(409).json({ error: "Termin trenutno nije moguće otkazati" });
    return;
  }

  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  response.json({ booking });
});

bookingsRouter.patch("/:id/decision", requireAuth, requireBarber, async (request, response) => {
  const parsed = decisionSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Odaberite prihvatanje ili odbijanje" }); return; }
  const bookingId = bookingIdParam(request);
  if (!bookingId) { response.status(404).json({ error: "Rezervacija nije pronađena" }); return; }
  const barber = request.user!.barberName!;
  const now = new Date();
  // A request whose time has passed can no longer be accepted or declined.
  const result = await prisma.booking.updateMany({
    where: { id: bookingId, barber, status: "PENDING", startsAt: { gte: now } },
    data: { status: parsed.data.status },
  });
  if (result.count === 0) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, barber }, select: { status: true, startsAt: true } });
    if (!booking) { response.status(404).json({ error: "Rezervacija nije pronađena" }); return; }
    if (booking.status === "CANCELLED") { response.status(409).json({ error: "Klijent je otkazao ovaj termin" }); return; }
    if (booking.status === "EXPIRED" || (booking.status === "PENDING" && booking.startsAt < now)) {
      await expireStaleRequests();
      response.status(409).json({ error: "Vrijeme ovog termina je prošlo" });
      return;
    }
    response.status(409).json({ error: "O ovoj rezervaciji je već odlučeno" });
    return;
  }
  const updated = await prisma.booking.findUnique({ where: { id: bookingId } });
  response.json({ booking: updated });
});
