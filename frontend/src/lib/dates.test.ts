import assert from "node:assert/strict";
import { test } from "node:test";
import { dateRange, localDateTime, localMidnight, nextDate } from "./dates.ts";

process.env.TZ = "Europe/Sarajevo";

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

