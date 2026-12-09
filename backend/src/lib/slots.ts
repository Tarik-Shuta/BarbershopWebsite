import { BOOKING_HORIZON_DAYS, CANCELLATION_CUTOFF_HOURS } from "./shopConfig.js";

const SHOP_TIME_ZONE = "Europe/Sarajevo";

const shopTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: SHOP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const shopDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHOP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isValidBookingSlot(startsAt: Date, now = new Date()): boolean {
  if (Number.isNaN(startsAt.getTime()) || startsAt <= now) return false;
  if (startsAt.getUTCSeconds() !== 0 || startsAt.getUTCMilliseconds() !== 0) return false;

  const parts = shopTime.formatToParts(startsAt);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);

  // 10:00 through the 19:30 closing slot, on the half hour.
  return hour >= 10 && hour < 20 && minute % 30 === 0;
}

/** Calendar day in shop time, as a day count since the Unix epoch. */
function shopDayNumber(date: Date): number {
  const parts = shopDate.formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(value("year"), value("month") - 1, value("day")) / 86_400_000;
}

/** True when startsAt falls on today or one of the next BOOKING_HORIZON_DAYS days, in shop time. */
export function isWithinBookingHorizon(startsAt: Date, now = new Date()): boolean {
  if (Number.isNaN(startsAt.getTime())) return false;
  return shopDayNumber(startsAt) - shopDayNumber(now) <= BOOKING_HORIZON_DAYS;
}

/** The latest moment a customer may still cancel a booking that starts at startsAt. */
export function cancellationDeadline(startsAt: Date): Date {
  return new Date(startsAt.getTime() - CANCELLATION_CUTOFF_HOURS * 60 * 60 * 1000);
}

/** True while there is still at least CANCELLATION_CUTOFF_HOURS before the appointment. */
export function isCancellable(startsAt: Date, now = new Date()): boolean {
  return now <= cancellationDeadline(startsAt);
}
