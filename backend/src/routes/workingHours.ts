import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireBarber } from "../lib/auth.js";
import { scheduleLockKey, takeLock } from "../lib/locks.js";
import { isShopClosedDay, isWithinWorkingHours, loadWeek, weekSchema, withShopClosures } from "../lib/workingHours.js";
import { CLOSED_WEEKDAYS } from "../lib/shopConfig.js";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED"] as const;
const conflictFormat = new Intl.DateTimeFormat("bs-BA", {
  timeZone: "Europe/Sarajevo", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** "Jedan termin je", "3 termina su", "5 termina je": Bosnian agreement for the conflict count. */
export function conflictCount(count: number) {
  const last = count % 10, lastTwo = count % 100;
  if (last === 1 && lastTwo !== 11) return count === 1 ? "Jedan termin je" : `${count} termin je`;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${count} termina su`;
  return `${count} termina je`;
}

export const workingHoursRouter = Router();
workingHoursRouter.use(requireAuth, requireBarber);

/** The barber's regular week; days never saved show the full shop day. */
workingHoursRouter.get("/", async (request, response) => {
  response.json({ hours: await loadWeek(prisma, request.user!.barberName!), shopClosedWeekdays: CLOSED_WEEKDAYS });
});

workingHoursRouter.put("/", async (request, response) => {
  const parsed = z.object({ hours: weekSchema }).safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Radno vrijeme nije ispravno" });
    return;
  }
  const barber = request.user!.barberName!;
  const week = withShopClosures(parsed.data.hours);

  // Exclusive schedule lock, as for time off: no booking can be inserted between the
  // conflict check and the save, and no new hours can land mid-booking.
  const result = await prisma.$transaction(async (transaction) => {
    await takeLock(transaction, scheduleLockKey(barber));
    const upcoming = await transaction.booking.findMany({
      where: { barber, status: { in: [...ACTIVE_STATUSES] }, startsAt: { gte: new Date() } },
      select: { startsAt: true },
      orderBy: { startsAt: "asc" },
    });
    // Bookings made before the shop closed that weekday are handled on their own (cancel or decline);
    // they must not block a barber from changing the rest of the week.
    const conflicts = upcoming.filter(({ startsAt }) => !isShopClosedDay(startsAt) && !isWithinWorkingHours(week, startsAt));
    if (conflicts.length) return { kind: "conflicts", conflicts } as const;

    await transaction.workingHours.deleteMany({ where: { barber } });
    await transaction.workingHours.createMany({ data: week.map((day) => ({ barber, ...day })) });
    return { kind: "saved" } as const;
  });

  if (result.kind === "conflicts") {
    const count = result.conflicts.length;
    const first = conflictFormat.format(result.conflicts[0]!.startsAt);
    response.status(409).json({
      error: `${conflictCount(count)} izvan novog radnog vremena (prvi: ${first}). Otkažite ih ili odbijte prije promjene.`,
    });
    return;
  }
  response.json({ hours: week, shopClosedWeekdays: CLOSED_WEEKDAYS });
});
