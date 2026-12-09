import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, dateInput, daysBetween, dayChip, firstOpenDay, longDate, dateRange, localDateTime, localMidnight, nextDate, weekdayOf } from "./dates.ts";

// Run in a different browser time zone to prove results follow shop time, not local time.
process.env.TZ = "America/New_York";

test("date range uses local wall time and the correct winter offset", () => {
  assert.deepEqual(dateRange("2026-01-15"), {
    from: "2026-01-15T00:00:00+01:00",
    to: "2026-01-16T00:00:00+01:00",
  });
});

test("date range uses the correct summer offset", () => {
  assert.deepEqual(dateRange("2026-07-15"), {
    from: "2026-07-15T00:00:00+02:00",
    to: "2026-07-16T00:00:00+02:00",
  });
});

test("date range handles a daylight saving transition", () => {
  assert.deepEqual(dateRange("2026-03-29"), {
    from: "2026-03-29T00:00:00+01:00",
    to: "2026-03-30T00:00:00+02:00",
  });
});

test("date helpers preserve local calendar date when creating appointments", () => {
  assert.equal(localMidnight("2026-01-15"), "2026-01-15T00:00:00+01:00");
  assert.equal(localDateTime("2026-07-15", "10:30"), "2026-07-15T10:30:00+02:00");
  assert.equal(nextDate("2026-03-29"), "2026-03-30");
});


test("calendar arithmetic crosses month and year boundaries", () => {
  assert.equal(nextDate("2026-01-31"), "2026-02-01");
  assert.equal(nextDate("2026-12-31"), "2027-01-01");
  assert.equal(addDays("2026-12-08", 30), "2027-01-07");
});

test("dateInput gives the Sarajevo calendar date of an instant", () => {
  assert.equal(dateInput(new Date("2026-01-15T23:30:00Z")), "2026-01-16");
  assert.equal(dateInput(new Date("2026-07-15T21:59:00Z")), "2026-07-15");
  assert.equal(dateInput(new Date("2026-07-15T22:00:00Z")), "2026-07-16");
});

test("slot times keep the Sarajevo offset across the autumn transition", () => {
  assert.equal(localDateTime("2026-10-24", "10:00"), "2026-10-24T10:00:00+02:00");
  assert.equal(localDateTime("2026-10-25", "10:00"), "2026-10-25T10:00:00+01:00");
});

test("empty or malformed input yields an empty string instead of throwing", () => {
  assert.equal(localDateTime("", "10:00"), "");
  assert.equal(localDateTime("2026-01-15", ""), "");
  assert.equal(localMidnight(""), "");
  assert.equal(nextDate(""), "");
  assert.deepEqual(dateRange(""), { from: "", to: "" });
  assert.equal(Number.isNaN(new Date(localDateTime("", "10:00")).getTime()), true);
});

test("dayChip and longDate name the calendar day in Bosnian, whatever the browser's zone", () => {
  assert.deepEqual(dayChip("2026-12-09"), { weekday: "sri", day: "9", month: "dec" });
  assert.equal(longDate("2026-12-09"), "srijeda, 9. decembar");
  assert.equal(dayChip(""), null);
  assert.equal(longDate("bad"), "");
});

test("daysBetween counts calendar days, including across month ends", () => {
  assert.equal(daysBetween("2026-12-08", "2026-12-08"), 0);
  assert.equal(daysBetween("2026-12-08", "2026-12-09"), 1);
  assert.equal(daysBetween("2026-12-30", "2027-01-02"), 3);
  assert.ok(Number.isNaN(daysBetween("", "2026-12-08")));
});

test("weekdayOf numbers shop dates from Monday", () => {
  assert.equal(weekdayOf("2026-12-07"), 1);
  assert.equal(weekdayOf("2026-12-12"), 6);
  assert.equal(weekdayOf("2026-12-13"), 7);
  assert.ok(Number.isNaN(weekdayOf("")));
});

test("firstOpenDay skips closed weekdays", () => {
  assert.equal(firstOpenDay("2026-12-13", [7]), "2026-12-14");
  assert.equal(firstOpenDay("2026-12-12", [7]), "2026-12-12");
  assert.equal(firstOpenDay("2026-12-12", [6, 7]), "2026-12-14");
});
