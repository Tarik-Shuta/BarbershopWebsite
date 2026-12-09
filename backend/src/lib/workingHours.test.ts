import assert from "node:assert/strict";
import { test } from "node:test";
import { CLOSED_DAY_ERROR, DEFAULT_WEEK, isShopClosedDay, isWithinWorkingHours, withShopClosures, mergeRanges, outsideHoursRanges, shopWeekdayMinute, weekSchema, type DayHours } from "./workingHours.js";
import { conflictCount } from "../routes/workingHours.js";

// Wednesday 14 Jan 2026 (winter, UTC+1) and Wednesday 15 Jul 2026 (summer, UTC+2), Sarajevo time.
const week = (changes: Partial<Record<number, Partial<DayHours>>>) =>
  DEFAULT_WEEK.map((day) => ({ ...day, ...changes[day.weekday] }));

test("reads the shop weekday and minute across daylight saving time", () => {
  assert.deepEqual(shopWeekdayMinute(new Date("2026-01-14T09:00:00Z")), { weekday: 3, minute: 600 });
  assert.deepEqual(shopWeekdayMinute(new Date("2026-07-15T08:00:00Z")), { weekday: 3, minute: 600 });
  assert.deepEqual(shopWeekdayMinute(new Date("2026-01-18T12:00:00Z")).weekday, 7);
});

test("the default week accepts every shop slot", () => {
  assert.equal(isWithinWorkingHours(DEFAULT_WEEK, new Date("2026-01-14T09:00:00Z")), true); // 10:00
  assert.equal(isWithinWorkingHours(DEFAULT_WEEK, new Date("2026-01-14T18:30:00Z")), true); // 19:30
});

test("a slot must start and finish inside the day's hours", () => {
  const hours = week({ 3: { opensAt: "12:00", closesAt: "16:00" } });
  assert.equal(isWithinWorkingHours(hours, new Date("2026-01-14T10:30:00Z")), false); // 11:30
  assert.equal(isWithinWorkingHours(hours, new Date("2026-01-14T11:00:00Z")), true); // 12:00
  assert.equal(isWithinWorkingHours(hours, new Date("2026-01-14T14:30:00Z")), true); // 15:30
  assert.equal(isWithinWorkingHours(hours, new Date("2026-01-14T15:00:00Z")), false); // 16:00
});

test("a closed day accepts nothing", () => {
  assert.equal(isWithinWorkingHours(week({ 3: { closed: true } }), new Date("2026-01-14T11:00:00Z")), false);
});

test("lists the hours a barber does not work as merged ranges", () => {
  const hours = week({ 3: { opensAt: "12:00", closesAt: "19:00" } });
  const ranges = outsideHoursRanges(hours, new Date("2026-01-13T23:00:00Z"), new Date("2026-01-14T23:00:00Z"));
  assert.deepEqual(ranges.map(({ startsAt, endsAt }) => [startsAt.toISOString(), endsAt.toISOString()]), [
    ["2026-01-14T09:00:00.000Z", "2026-01-14T11:00:00.000Z"], // 10:00–12:00
    ["2026-01-14T18:00:00.000Z", "2026-01-14T19:00:00.000Z"], // 19:00–20:00
  ]);
  assert.equal(outsideHoursRanges(DEFAULT_WEEK, new Date("2026-01-13T23:00:00Z"), new Date("2026-01-14T23:00:00Z")).length, 0);
});

test("a closed day is one range covering opening hours", () => {
  const ranges = outsideHoursRanges(week({ 3: { closed: true } }), new Date("2026-07-14T22:00:00Z"), new Date("2026-07-15T22:00:00Z"));
  assert.deepEqual(ranges.map(({ startsAt, endsAt }) => [startsAt.toISOString(), endsAt.toISOString()]), [
    ["2026-07-15T08:00:00.000Z", "2026-07-15T18:00:00.000Z"],
  ]);
});

test("merges overlapping and touching ranges", () => {
  const at = (iso: string) => new Date(iso);
  const merged = mergeRanges([
    { startsAt: at("2026-01-14T12:00:00Z"), endsAt: at("2026-01-14T13:00:00Z") },
    { startsAt: at("2026-01-14T09:00:00Z"), endsAt: at("2026-01-14T11:00:00Z") },
    { startsAt: at("2026-01-14T11:00:00Z"), endsAt: at("2026-01-14T11:30:00Z") },
    { startsAt: at("2026-01-14T12:30:00Z"), endsAt: at("2026-01-14T14:00:00Z") },
  ]);
  assert.deepEqual(merged.map(({ startsAt, endsAt }) => [startsAt.toISOString(), endsAt.toISOString()]), [
    ["2026-01-14T09:00:00.000Z", "2026-01-14T11:30:00.000Z"],
    ["2026-01-14T12:00:00.000Z", "2026-01-14T14:00:00.000Z"],
  ]);
});

test("validates a full week inside shop hours on the half hour", () => {
  assert.equal(weekSchema.safeParse(DEFAULT_WEEK).success, true);
  assert.equal(weekSchema.safeParse(DEFAULT_WEEK.slice(1)).success, false);
  assert.equal(weekSchema.safeParse(week({ 1: { opensAt: "09:30" } })).success, false);
  assert.equal(weekSchema.safeParse(week({ 1: { closesAt: "20:30" } })).success, false);
  assert.equal(weekSchema.safeParse(week({ 1: { opensAt: "12:15" } })).success, false);
  assert.equal(weekSchema.safeParse(week({ 1: { opensAt: "15:00", closesAt: "14:00" } })).success, false);
  assert.equal(weekSchema.safeParse(week({ 1: { closed: true, opensAt: "15:00", closesAt: "14:00" } })).success, true);
  assert.equal(weekSchema.safeParse(DEFAULT_WEEK.map((day) => ({ ...day, weekday: 1 }))).success, false);
});

test("conflict counts use Bosnian agreement", () => {
  assert.deepEqual([1, 2, 4, 5, 12, 21, 22].map(conflictCount), [
    "Jedan termin je", "2 termina su", "4 termina su", "5 termina je", "12 termina je", "21 termin je", "22 termina su",
  ]);
});

test("Sunday is closed for the whole shop", () => {
  const sunday = new Date("2026-01-18T11:00:00Z"); // Sunday 12:00 in Sarajevo
  assert.equal(isShopClosedDay(sunday), true);
  assert.equal(isShopClosedDay(new Date("2026-01-17T11:00:00Z")), false); // Saturday
  assert.equal(isWithinWorkingHours(DEFAULT_WEEK, sunday), false);
  assert.equal(CLOSED_DAY_ERROR, "Nedjeljom ne radimo. Odaberite drugi dan.");
});

test("saved hours cannot reopen a day the shop is closed", () => {
  const reopened = DEFAULT_WEEK.map((day) => ({ ...day, closed: false }));
  assert.equal(withShopClosures(reopened).find((day) => day.weekday === 7)?.closed, true);
  assert.equal(withShopClosures(reopened).find((day) => day.weekday === 6)?.closed, false);
});

test("a Sunday shows as one blocked range in availability", () => {
  const ranges = outsideHoursRanges(DEFAULT_WEEK, new Date("2026-01-17T23:00:00Z"), new Date("2026-01-18T23:00:00Z"));
  assert.deepEqual(ranges.map(({ startsAt, endsAt }) => [startsAt.toISOString(), endsAt.toISOString()]), [
    ["2026-01-18T09:00:00.000Z", "2026-01-18T19:00:00.000Z"],
  ]);
});
