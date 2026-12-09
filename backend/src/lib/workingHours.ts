import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { CLOSED_WEEKDAYS } from "./shopConfig.js";

const SHOP_TIME_ZONE = "Europe/Sarajevo";
const SLOT_MINUTES = 30;
/** Shop opening hours, the outer bound for any barber's weekly hours. */
export const SHOP_OPENS_AT = "10:00";
export const SHOP_CLOSES_AT = "20:00";

/** One weekday of a barber's regular week. weekday: 1 = Monday … 7 = Sunday, in shop time. */
export type DayHours = { weekday: number; closed: boolean; opensAt: string; closesAt: string };

/** Days the whole shop is closed stay closed whatever a barber saved. */
export const withShopClosures = (week: DayHours[]): DayHours[] =>
  week.map((day) => (CLOSED_WEEKDAYS.includes(day.weekday) ? { ...day, closed: true } : day));

/** Without saved hours a barber works the full shop day on every day the shop is open. */
export const DEFAULT_WEEK: DayHours[] = withShopClosures(Array.from({ length: 7 }, (_, index) => ({
  weekday: index + 1,
  closed: false,
  opensAt: SHOP_OPENS_AT,
  closesAt: SHOP_CLOSES_AT,
})));

const halfHour = z.string().regex(/^([01]\d|2[0-3]):(00|30)$/, "Vrijeme mora biti na pola sata");

export const weekSchema = z
  .array(
    z
      .object({ weekday: z.number().int().min(1).max(7), closed: z.boolean(), opensAt: halfHour, closesAt: halfHour })
      .refine((day) => day.closed || (day.opensAt >= SHOP_OPENS_AT && day.closesAt <= SHOP_CLOSES_AT), {
        message: `Radno vrijeme mora biti između ${SHOP_OPENS_AT} i ${SHOP_CLOSES_AT}`,
      })
      .refine((day) => day.closed || day.opensAt < day.closesAt, { message: "Kraj radnog vremena mora biti nakon početka" }),
  )
  .length(7)
  .refine((days) => new Set(days.map(({ weekday }) => weekday)).size === 7, { message: "Unesite svaki dan u sedmici jednom" });

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const shopClock = new Intl.DateTimeFormat("en-GB", { timeZone: SHOP_TIME_ZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Shop-time weekday (1 = Monday) and minute of the day for an instant. */
export function shopWeekdayMinute(instant: Date) {
  const parts = shopClock.formatToParts(instant);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return { weekday: WEEKDAYS[part("weekday")] ?? 0, minute: Number(part("hour")) * 60 + Number(part("minute")) };
}

/** True when startsAt falls on a weekday the whole shop is closed. */
export const isShopClosedDay = (instant: Date) => CLOSED_WEEKDAYS.includes(shopWeekdayMinute(instant).weekday);

const CLOSED_DAY_NAMES: Record<number, string> = { 1: "ponedjeljkom", 2: "utorkom", 3: "srijedom", 4: "četvrtkom", 5: "petkom", 6: "subotom", 7: "nedjeljom" };
/** "Nedjeljom ne radimo. Odaberite drugi dan." */
export const CLOSED_DAY_ERROR = `${CLOSED_WEEKDAYS.map((weekday) => CLOSED_DAY_NAMES[weekday]).join(" i ").replace(/^./, (letter) => letter.toUpperCase())} ne radimo. Odaberite drugi dan.`;

/** True when a 30-minute appointment starting at startsAt fits inside the barber's hours that day. */
export function isWithinWorkingHours(week: DayHours[], startsAt: Date): boolean {
  const { weekday, minute } = shopWeekdayMinute(startsAt);
  const day = week.find((item) => item.weekday === weekday);
  if (!day || day.closed) return false;
  return minute >= toMinutes(day.opensAt) && minute + SLOT_MINUTES <= toMinutes(day.closesAt);
}

/** The barber's week, filling days without a saved row with the full shop day. */
export async function loadWeek(db: Prisma.TransactionClient | PrismaClient, barber: string): Promise<DayHours[]> {
  const rows = await db.workingHours.findMany({ where: { barber }, select: { weekday: true, closed: true, opensAt: true, closesAt: true } });
  return withShopClosures(DEFAULT_WEEK.map((day) => rows.find((row) => row.weekday === day.weekday) ?? day));
}

/**
 * Shop slots in [from, to) the barber does not work, as merged 30-minute ranges, so
 * clients can grey them out exactly like time off.
 */
export function outsideHoursRanges(week: DayHours[], from: Date, to: Date) {
  const step = SLOT_MINUTES * 60_000;
  const ranges: { startsAt: Date; endsAt: Date }[] = [];
  for (let time = Math.ceil(from.getTime() / step) * step; time < to.getTime(); time += step) {
    const instant = new Date(time);
    const { minute } = shopWeekdayMinute(instant);
    const isShopSlot = minute >= toMinutes(SHOP_OPENS_AT) && minute + SLOT_MINUTES <= toMinutes(SHOP_CLOSES_AT);
    if (!isShopSlot || isWithinWorkingHours(week, instant)) continue;
    const last = ranges.at(-1);
    if (last && last.endsAt.getTime() === time) last.endsAt = new Date(time + step);
    else ranges.push({ startsAt: instant, endsAt: new Date(time + step) });
  }
  return ranges;
}

/** Sorts and merges overlapping or touching ranges. */
export function mergeRanges(ranges: { startsAt: Date; endsAt: Date }[]) {
  const sorted = [...ranges].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const merged: { startsAt: Date; endsAt: Date }[] = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range.startsAt <= last.endsAt) {
      if (range.endsAt > last.endsAt) last.endsAt = range.endsAt;
    } else {
      merged.push({ startsAt: range.startsAt, endsAt: range.endsAt });
    }
  }
  return merged;
}
