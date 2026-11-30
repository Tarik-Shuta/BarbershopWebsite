import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireBarber } from "../lib/auth.js";
import { isValidBookingSlot } from "../lib/slots.js";
import { SERVICES } from "../lib/shopConfig.js";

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
  if (!parsed.success) { response.status(400).json({ error: "Choose a barber and date" }); return; }
  const dayStart = new Date(parsed.data.from);
  const dayEnd = new Date(parsed.data.to);
  const barberExists = await prisma.user.findFirst({ where: { role: "BARBER", barberName: parsed.data.barber }, select: { id: true } });
  if (!barberExists) { response.status(400).json({ error: "Choose a valid barber" }); return; }
  const bookings = await prisma.booking.findMany({
    where: { barber: parsed.data.barber, startsAt: { gte: dayStart, lt: dayEnd }, status: { in: ["PENDING", "CONFIRMED"] } },
    select: { startsAt: true },
  });
  response.json({ booked: bookings.map(({ startsAt }) => startsAt.toISOString()) });
});

bookingsRouter.post("/", requireAuth, async (request, response) => {
  const parsed = createBookingSchema.safeParse(request.body);

  if (!parsed.success) {
    response.status(400).json({ error: "Invalid booking details", details: parsed.error.issues });
    return;
  }

  const [barberExists, validService] = await Promise.all([
    prisma.user.findFirst({ where: { role: "BARBER", barberName: parsed.data.barber }, select: { id: true } }),
    Promise.resolve((SERVICES as readonly string[]).includes(parsed.data.service)),
  ]);
  if (!barberExists || !validService) { response.status(400).json({ error: "Invalid booking details" }); return; }

  const startsAt = new Date(parsed.data.startsAt);
  if (!isValidBookingSlot(startsAt)) {
    response.status(400).json({ error: "Choose a future 30-minute slot between 10:00 and 20:00" });
    return;
  }

  const account = request.user;
  if (!account) {
    response.status(401).json({ error: "Authentication is required" });
    return;
  }

  const booking = await prisma.$transaction(async (transaction) => {
    // Serialize booking attempts for this barber and exact time. The transaction
    // lock stays held until the conflict check and insert have both completed.
    const lockKey = JSON.stringify([parsed.data.barber, startsAt.toISOString()]);
    await transaction.$queryRaw`
      WITH lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))
      )
      SELECT 1 FROM lock
    `;

    const conflict = await transaction.booking.findFirst({
      where: { barber: parsed.data.barber, startsAt, status: { in: ["PENDING", "CONFIRMED"] } },
      select: { id: true },
    });
    if (conflict) return null;

    return transaction.booking.create({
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
  });

  if (!booking) {
    response.status(409).json({ error: "That slot has just been booked. Please choose another." });
    return;
  }

  response.status(201).json({ booking });
});

const barberBookingSchema = createBookingSchema.omit({ barber: true }).extend({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(1).max(30),
});

bookingsRouter.post("/for-customer", requireAuth, requireBarber, async (request, response) => {
  const parsed = barberBookingSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid booking details", details: parsed.error.issues });
    return;
  }
  if (!(SERVICES as readonly string[]).includes(parsed.data.service)) {
    response.status(400).json({ error: "Invalid booking details" });
    return;
  }
  const barber = request.user!.barberName!;
  const startsAt = new Date(parsed.data.startsAt);
  if (!isValidBookingSlot(startsAt)) {
    response.status(400).json({ error: "Choose a future 30-minute slot between 10:00 and 20:00" });
    return;
  }
  const booking = await prisma.$transaction(async (transaction) => {
    const lockKey = JSON.stringify([barber, startsAt.toISOString()]);
    await transaction.$queryRaw`WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) SELECT 1 FROM lock`;
    const conflict = await transaction.booking.findFirst({
      where: { barber, startsAt, status: { in: ["PENDING", "CONFIRMED"] } }, select: { id: true },
    });
    if (conflict) return null;
    return transaction.booking.create({
      data: { name: parsed.data.name, phone: parsed.data.phone, barber, service: parsed.data.service, startsAt, notes: parsed.data.notes ?? null, status: "CONFIRMED" },
    });
  });
  if (!booking) {
    response.status(409).json({ error: "That slot has just been booked. Please choose another." });
    return;
  }
  response.status(201).json({ booking });
});

bookingsRouter.get("/mine", requireAuth, async (request, response) => {
  const bookings = await prisma.booking.findMany({ where: { userId: request.user!.id }, orderBy: { startsAt: "asc" } });
  response.json({ bookings });
});

bookingsRouter.get("/queue", requireAuth, requireBarber, async (request, response) => {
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
    response.status(400).json({ error: "Choose a valid day" });
    return;
  }

  const bookings = await prisma.booking.findMany({
    where: {
      barber: request.user!.barberName!,
      status: "CONFIRMED",
      startsAt: { gte: new Date(Math.max(new Date(parsed.data.from).getTime(), Date.now())), lt: new Date(parsed.data.to) },
    },
    orderBy: { startsAt: "asc" },
  });
  response.json({ bookings });
});

bookingsRouter.patch("/:id/decision", requireAuth, requireBarber, async (request, response) => {
  const parsed = decisionSchema.safeParse(request.body);
  if (!parsed.success) { response.status(400).json({ error: "Choose accept or decline" }); return; }
  const bookingId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  if (!bookingId) { response.status(404).json({ error: "Booking not found" }); return; }
  const barber = request.user!.barberName!;
  const result = await prisma.booking.updateMany({
    where: { id: bookingId, barber, status: "PENDING" },
    data: { status: parsed.data.status },
  });
  if (result.count === 0) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, barber }, select: { id: true } });
    if (!booking) { response.status(404).json({ error: "Booking not found" }); return; }
    response.status(409).json({ error: "This booking has already been decided" });
    return;
  }
  const updated = await prisma.booking.findUnique({ where: { id: bookingId } });
  response.json({ booking: updated });
});
