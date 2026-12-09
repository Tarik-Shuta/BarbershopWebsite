import { SHOP_TIME_ZONE, dateInput, daysBetween, longDate, today } from "../../lib/dates.ts";

export type BookingStatus = "PENDING" | "CONFIRMED" | "DECLINED" | "CANCELLED" | "EXPIRED";

export type Booking = {
  id: string;
  name: string;
  phone: string;
  service: string;
  startsAt: string;
  status: BookingStatus;
  notes: string | null;
  user?: { email: string } | null;
};

export type Cancellation = {
  id: string;
  name: string;
  phone: string;
  service: string;
  startsAt: string;
  cancelledAt: string | null;
};

export type Blocked = { startsAt: string; endsAt: string };

/** The shop's 30-minute slots, 10:00 through the 19:30 closing slot (backend lib/slots.ts). */
export const SLOT_TIMES = Array.from({ length: 20 }, (_, index) => `${String(10 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`);
export const SLOT_MS = 30 * 60 * 1000;

/** Requests starting this soon get an "answer soon" hint; unanswered ones expire at their start. */
export const EXPIRING_SOON_MS = 3 * 60 * 60 * 1000;

const clockFormat = new Intl.DateTimeFormat("bs-BA", { timeZone: SHOP_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const shortDayFormat = new Intl.DateTimeFormat("bs-BA", { timeZone: SHOP_TIME_ZONE, weekday: "short", day: "numeric", month: "short" });
const relativeTime = new Intl.RelativeTimeFormat("bs-BA", { numeric: "auto" });

export const clock = (value: string) => clockFormat.format(new Date(value));

// Shop dates ("YYYY-MM-DD") are formatted at UTC noon in UTC, so the browser's zone can't shift the day.
const datePartsFormat = new Intl.DateTimeFormat("bs-BA", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** { weekday: "petak", day: "11", month: "decembar", year: "2026" } for a shop date "YYYY-MM-DD". */
export function dateParts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const parts = datePartsFormat.formatToParts(new Date(Date.UTC(year!, month! - 1, day!, 12)));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return { weekday: part("weekday"), day: part("day"), month: part("month"), year: part("year") };
}
export const shortDay = (value: string) => shortDayFormat.format(new Date(value));
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Danas", "Sutra", "Jučer", otherwise "Petak, 18. decembar" for a shop date "YYYY-MM-DD". */
export function dayName(date: string) {
  const offset = daysBetween(today(), date);
  if (offset === 0) return "Danas";
  if (offset === 1) return "Sutra";
  if (offset === -1) return "Jučer";
  return capitalize(longDate(date));
}

/** The shop date ("YYYY-MM-DD") an ISO instant falls on. */
export const shopDate = (value: string) => dateInput(new Date(value));

/** "upravo", "prije 5 minuta", "jučer": how long before `nowMs` something happened. */
export function ago(value: string, nowMs: number) {
  const seconds = Math.round((new Date(value).getTime() - nowMs) / 1000);
  if (seconds > -60) return "upravo";
  const minutes = Math.round(seconds / 60);
  if (minutes > -60) return relativeTime.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relativeTime.format(hours, "hour");
  return relativeTime.format(Math.round(hours / 24), "day");
}

/** Bosnian count agreement: plural(1, "termin", "termina", "termina") and so on for 2–4 and 5+. */
export function plural(count: number, one: string, few: string, many: string) {
  const last = count % 10, lastTwo = count % 100;
  if (last === 1 && lastTwo !== 11) return `${count} ${one}`;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${count} ${few}`;
  return `${count} ${many}`;
}

export const inBlock = (instant: Date, blocks: Blocked[]) =>
  blocks.some((block) => instant >= new Date(block.startsAt) && instant < new Date(block.endsAt));

/** Groups items by the shop date of their start, in the order given. */
export function groupByDay<T extends { startsAt: string }>(items: T[]) {
  const groups: { date: string; items: T[] }[] = [];
  for (const item of items) {
    const date = shopDate(item.startsAt);
    const group = groups.at(-1);
    if (group?.date === date) group.items.push(item);
    else groups.push({ date, items: [item] });
  }
  return groups;
}

export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";
export const fieldClass =
  "mt-1.5 block w-full rounded-xl border border-rule bg-ink px-3.5 py-2.5 text-base text-white placeholder:text-white/30 transition-colors focus:border-cyan-300/70 focus:outline-none";
export const primaryButton =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-cyan-400 px-5 text-sm font-semibold text-ink transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
export const ghostButton =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/15 px-5 text-sm font-medium text-white/80 transition-colors hover:border-white/35 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;
