import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TIME_OFF_DAYS, timeOffSchema } from "./timeOff.js";

test("accepts a whole-day block with an optional reason", () => {
  assert.equal(timeOffSchema.safeParse({ startsAt: "2099-01-01T00:00:00+01:00", endsAt: "2099-01-02T00:00:00+01:00" }).success, true);
  assert.equal(timeOffSchema.safeParse({ startsAt: "2099-01-01T12:00:00+01:00", endsAt: "2099-01-01T14:00:00+01:00", reason: "Doktor" }).success, true);
});

test("rejects a block that ends before it starts", () => {
  assert.equal(timeOffSchema.safeParse({ startsAt: "2099-01-02T00:00:00Z", endsAt: "2099-01-01T00:00:00Z" }).success, false);
  assert.equal(timeOffSchema.safeParse({ startsAt: "2099-01-01T00:00:00Z", endsAt: "2099-01-01T00:00:00Z" }).success, false);
});

test("rejects blocks longer than the maximum and oversized reasons", () => {
  const start = new Date("2099-01-01T00:00:00Z");
  const tooLong = new Date(start.getTime() + (MAX_TIME_OFF_DAYS + 1) * 86_400_000);
  assert.equal(timeOffSchema.safeParse({ startsAt: start.toISOString(), endsAt: tooLong.toISOString() }).success, false);
  assert.equal(timeOffSchema.safeParse({ startsAt: "2099-01-01T00:00:00Z", endsAt: "2099-01-02T00:00:00Z", reason: "x".repeat(201) }).success, false);
});
