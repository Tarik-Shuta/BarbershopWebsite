// All booking dates and times are in the shop's time zone, whatever time zone
// the visitor's browser uses. The backend validates slots in the same zone.
export const SHOP_TIME_ZONE = "Europe/Sarajevo";

const MINUTE_MS = 60_000;

const shopPartsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHOP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const pad = (value: number) => String(value).padStart(2, "0");

function shopParts(instant: number) {
  const parts: Record<string, number> = {};
  for (const part of shopPartsFormat.formatToParts(new Date(instant))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return parts as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Shop UTC offset in minutes at the given instant (e.g. 60 in winter, 120 in summer). */
function shopOffsetMinutes(instant: number) {
  const wholeSecond = instant - (((instant % 1000) + 1000) % 1000);
  const p = shopParts(wholeSecond);
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - wholeSecond) / MINUTE_MS);
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

function parseDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year: year!, month: month!, day: day! };
}

function datePart(date: Date) {
  const p = shopParts(date.getTime());
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/**
 * ISO timestamp, with the shop's offset, for a shop wall-clock date ("YYYY-MM-DD") and time ("HH:MM").
 * Returns "" for malformed input (e.g. an empty date field), which `new Date("")` treats as invalid.
 */
function withShopOffset(date: string, time: string) {
  if (!DATE_PATTERN.test(date) || !TIME_PATTERN.test(time)) return "";
  const { year, month, day } = parseDate(date);
  const [hour, minute] = time.split(":").map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour!, minute!);
  // Two passes resolve the offset correctly on daylight saving transition days.
  const firstGuess = shopOffsetMinutes(wallAsUtc);
  const offset = shopOffsetMinutes(wallAsUtc - firstGuess * MINUTE_MS);
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return `${date}T${time}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Today's date in the shop's time zone. */
export const today = () => datePart(new Date());

/** The shop-time calendar date of an instant. */
export const dateInput = (date: Date) => datePart(date);

export const localDateTime = withShopOffset;

export const localMidnight = (date: string) => withShopOffset(date, "00:00");

/** Adds calendar days to "YYYY-MM-DD"; returns "" for malformed input. */
export function addDays(date: string, days: number) {
  if (!DATE_PATTERN.test(date)) return "";
  const { year, month, day } = parseDate(date);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export const nextDate = (date: string) => addDays(date, 1);

export function dateRange(value: string) {
  const next = nextDate(value);
  return { from: localMidnight(value), to: localMidnight(next) };
}

// Calendar dates ("YYYY-MM-DD") are already shop dates, so they are formatted at UTC noon in UTC:
// the browser's own time zone can never shift them to a neighbouring day.
const calendarNoon = (date: string) => {
  const { year, month, day } = parseDate(date);
  return new Date(Date.UTC(year, month - 1, day, 12));
};
const dayChipFormat = new Intl.DateTimeFormat("bs-BA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longDateFormat = new Intl.DateTimeFormat("bs-BA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Parts for a compact day picker: { weekday: "sri", day: "9", month: "dec" }; null for malformed input. */
export function dayChip(date: string) {
  if (!DATE_PATTERN.test(date)) return null;
  const parts = Object.fromEntries(dayChipFormat.formatToParts(calendarNoon(date)).map(({ type, value }) => [type, value]));
  return { weekday: parts.weekday ?? "", day: parts.day ?? "", month: (parts.month ?? "").replace(/\.$/, "") };
}

/** "srijeda, 9. decembar"; "" for malformed input. */
export function longDate(date: string) {
  return DATE_PATTERN.test(date) ? longDateFormat.format(calendarNoon(date)) : "";
}

/** Whole calendar days from `from` to `to` (both "YYYY-MM-DD"); NaN for malformed input. */
export function daysBetween(from: string, to: string) {
  if (!DATE_PATTERN.test(from) || !DATE_PATTERN.test(to)) return Number.NaN;
  return Math.round((calendarNoon(to).getTime() - calendarNoon(from).getTime()) / 86_400_000);
}

/** Weekday of a shop date "YYYY-MM-DD": 1 = Monday … 7 = Sunday; NaN for malformed input. */
export function weekdayOf(date: string) {
  if (!DATE_PATTERN.test(date)) return Number.NaN;
  return calendarNoon(date).getUTCDay() || 7;
}

/** The first date from `date` on (inclusive) that is not a closed weekday. */
export function firstOpenDay(date: string, closedWeekdays: readonly number[]) {
  let day = date;
  for (let step = 0; step < 7 && closedWeekdays.includes(weekdayOf(day)); step++) day = addDays(day, 1);
  return day;
}
