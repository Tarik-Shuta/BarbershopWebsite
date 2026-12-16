import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireBarber } from "../lib/auth.js";
import { scheduleLockKey, takeLock } from "../lib/locks.js";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED"] as const;
/** Longest single block, e.g. a long holiday. */
export const MAX_TIME_OFF_DAYS = 60;
/** Upcoming blocks one barber may hold, to keep the list and availability queries small. */
const MAX_UPCOMING_TIME_OFF = 100;

export const timeOffSchema = z
  .object({
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    reason: z.string().trim().max(200).optional(),
  })
  .refine(({ startsAt, endsAt }) => new Date(endsAt) > new Date(startsAt), { message: "Kraj mora biti nakon početka" })
  .refine(
    ({ startsAt, endsAt }) => new Date(endsAt).getTime() - new Date(startsAt).getTime() <= MAX_TIME_OFF_DAYS * 86_400_000,
    { message: `Neradno vrijeme može trajati najviše ${MAX_TIME_OFF_DAYS} dana` },
  );

export const timeOffRouter = Router();
timeOffRouter.use(requireAuth, requireBarber);

/** The barber's current and upcoming time off, soonest first. */
timeOffRouter.get("/", async (request, response) => {
  const timeOff = await prisma.timeOff.findMany({
    where: { barber: request.user!.barberName!, endsAt: { gt: new Date() } },
    select: { id: true, startsAt: true, endsAt: true, reason: true },
    orderBy: { startsAt: "asc" },
  });
  response.json({ timeOff });
});

timeOffRouter.post("/", async (request, response) => {
  const parsed = timeOffSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Podaci nisu ispravni" });
    return;
  }
  const barber = request.user!.barberName!;
  const startsAt = new Date(parsed.data.startsAt);
  const endsAt = new Date(parsed.data.endsAt);
  if (endsAt <= new Date()) { response.status(400).json({ error: "Odaberite vrijeme u budućnosti" }); return; }

  // The exclusive schedule lock waits for in-flight bookings of this barber and keeps
  // new ones out until the block exists, so no booking can slip into the range.
  const result = await prisma.$transaction(async (transaction) => {
    await takeLock(transaction, scheduleLockKey(barber));
    const upcoming = await transaction.timeOff.count({ where: { barber, endsAt: { gt: new Date() } } });
    if (upcoming >= MAX_UPCOMING_TIME_OFF) return { kind: "limit" } as const;
    // Appointments that already started (e.g. this morning when blocking the rest of today) don't count.
    const now = new Date();
    const conflicts = await transaction.booking.count({
      where: { barber, status: { in: [...ACTIVE_STATUSES] }, startsAt: { gte: startsAt > now ? startsAt : now, lt: endsAt } },
    });
    if (conflicts > 0) return { kind: "conflicts", conflicts } as const;
    const block = await transaction.timeOff.create({
      data: { barber, startsAt, endsAt, reason: parsed.data.reason || null },
      select: { id: true, startsAt: true, endsAt: true, reason: true },
    });
    return { kind: "created", block } as const;
  });

  if (result.kind === "limit") {
    response.status(409).json({ error: `Možete imati najviše ${MAX_UPCOMING_TIME_OFF} unosa neradnog vremena` });
    return;
  }
  if (result.kind === "conflicts") {
    const count = result.conflicts;
    response.status(409).json({
      error: `U ovom periodu imate ${count} ${count % 10 === 1 && count % 100 !== 11 ? "termin" : "termina"}. Otkažite ih ili odbijte prije blokiranja.`,
    });
    return;
  }
  response.status(201).json({ timeOff: result.block });
});

timeOffRouter.delete("/:id", async (request, response) => {
  const id = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const result = await prisma.timeOff.deleteMany({ where: { id, barber: request.user!.barberName! } });
  if (result.count === 0) { response.status(404).json({ error: "Neradno vrijeme nije pronađeno" }); return; }
  response.status(204).end();
});
